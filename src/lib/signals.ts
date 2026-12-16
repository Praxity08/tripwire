// Signal engine: turns news items into scored signals. Gemini reads the news; code does the maths.

import { analyzeNews, isRetryableAiError, type NewsAnalysis } from "./ai";
import { BUYABLE_EVENTS, type EventType, type Rules, type SourceKind, type Tuning } from "./config";
import { sql } from "./db";
import { earningsFor, profile as finnhubProfile } from "./finnhub";
import {
  avgVolumes,
  dayInfo,
  isTradable,
  quotes,
  relativeVolume,
  type DayInfo,
  type Quote,
} from "./market";
import {
  combineScore,
  describeFactors,
  earningsSurprise,
  effectiveHoursSince,
  freshness,
  marketConfirmation,
  marketRegime,
  roomToMove,
  sizeFactor,
  type ScoreFactors,
} from "./scoring";
import { eightKText } from "./sec";
import { activeLessons, getImpacts, getRules, getTrust, getTuning } from "./state";
import { etDate } from "./time";
import { confirmsFdaEvent } from "./labels";

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export interface ScoringContext {
  job: string;
  now: Date;
  day: DayInfo;
  rules: Rules;
  tuning: Tuning;
  trust: Record<SourceKind, number>;
  impacts: Record<EventType, number>;
  measuredEvents: Set<EventType>; // event types with 30+ events in the study
  lessons: string[];
  spy: Quote;
}

export async function scoringContext(job: string, now = new Date()): Promise<ScoringContext> {
  const [day, rules, tuning, trust, impacts, lessons, q, measured] = await Promise.all([
    dayInfo(now),
    getRules(),
    getTuning(),
    getTrust(),
    getImpacts(),
    activeLessons(),
    quotes(["SPY"]),
    sql`SELECT event_type FROM event_stats WHERE n_events >= 30`,
  ]);
  return {
    job,
    now,
    day,
    rules,
    tuning,
    trust,
    impacts,
    measuredEvents: new Set(measured.map((r) => r.event_type as EventType)),
    lessons: lessons.map((l) => l.text),
    spy: q.SPY,
  };
}

// --------------------------------------------------------------- company data

async function companyProfile(ticker: string) {
  const r = await sql`SELECT name, market_cap, sector FROM company_profiles WHERE ticker = ${ticker}`;
  if (r[0]?.name) return { marketCap: r[0].market_cap ? Number(r[0].market_cap) : null, sector: r[0].sector as string | null };
  const p = await finnhubProfile(ticker).catch(() => null);
  if (p) {
    await sql`INSERT INTO company_profiles (ticker, name, market_cap, shares_outstanding, sector)
              VALUES (${ticker}, ${p.name}, ${p.marketCapUsd}, ${p.sharesOutstanding}, ${p.sector})
              ON CONFLICT (ticker) DO UPDATE SET name = EXCLUDED.name, market_cap = EXCLUDED.market_cap,
                shares_outstanding = EXCLUDED.shares_outstanding, sector = EXCLUDED.sector`;
    return { marketCap: p.marketCapUsd, sector: p.sector };
  }
  return { marketCap: null, sector: null };
}

export async function sectorOf(ticker: string): Promise<string | null> {
  return (await companyProfile(ticker)).sector;
}

function shiftDate(d: string, n: number) {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

async function earningsNumbers(ticker: string, today: string) {
  const from = shiftDate(today, -4);
  let r = await sql`SELECT * FROM earnings WHERE ticker = ${ticker} AND report_date BETWEEN ${from} AND ${today}
                    ORDER BY report_date DESC LIMIT 1`;
  if (!r[0] || r[0].eps_actual === null) {
    const row = await earningsFor(ticker, from, today).catch(() => null);
    if (row) {
      await sql`INSERT INTO earnings (ticker, report_date, hour, eps_estimate, eps_actual, revenue_estimate, revenue_actual)
                VALUES (${ticker}, ${row.date}, ${row.hour}, ${row.epsEstimate}, ${row.epsActual}, ${row.revenueEstimate}, ${row.revenueActual})
                ON CONFLICT (ticker, report_date) DO UPDATE SET eps_estimate = EXCLUDED.eps_estimate, eps_actual = EXCLUDED.eps_actual,
                  revenue_estimate = EXCLUDED.revenue_estimate, revenue_actual = EXCLUDED.revenue_actual, updated_at = now()`;
      r = [{ eps_estimate: row.epsEstimate, eps_actual: row.epsActual, revenue_estimate: row.revenueEstimate, revenue_actual: row.revenueActual, report_date: row.date }];
    }
  }
  const e = r[0];
  if (!e) return null;
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return { epsEstimate: n(e.eps_estimate), epsActual: n(e.eps_actual), revenueEstimate: n(e.revenue_estimate), revenueActual: n(e.revenue_actual) };
}

function earningsContextText(e: Awaited<ReturnType<typeof earningsNumbers>>): string | null {
  if (!e || (e.epsEstimate === null && e.revenueEstimate === null)) return null;
  const parts = [];
  if (e.epsEstimate !== null) parts.push(`EPS estimate ${e.epsEstimate}${e.epsActual !== null ? `, actual ${e.epsActual}` : ""}`);
  if (e.revenueEstimate !== null)
    parts.push(`revenue estimate $${(e.revenueEstimate / 1e6).toFixed(1)}M${e.revenueActual !== null ? `, actual $${(e.revenueActual / 1e6).toFixed(1)}M` : ""}`);
  return parts.join("; ");
}

/** A second, independent source (SEC vs news wire) reporting on the same ticker in the last 24h. */
async function corroborated(ticker: string, source: string, newsId: string): Promise<boolean> {
  const r = await sql`SELECT 1 FROM news_items WHERE ${ticker} = ANY(tickers) AND id <> ${newsId} AND source <> ${source}
                      AND published_at > now() - interval '24 hours' LIMIT 1`;
  return r.length > 0;
}

// --------------------------------------------------------------- scoring

interface NewsRow {
  id: string;
  source: string;
  source_kind: SourceKind;
  url: string;
  headline: string;
  summary: string | null;
  body: string | null;
  published_at: string | Date;
  tickers: string[];
  item_codes: string[];
  insider: any;
}

export interface ScoredSignal {
  id: number;
  ticker: string;
  status: string;
  score: number;
  reason: string;
}

async function insiderAnalysis(item: NewsRow): Promise<NewsAnalysis | null> {
  const b = item.insider;
  if (!b?.ticker) return null;
  const owners = await sql`SELECT DISTINCT insider->>'owner' AS owner FROM news_items
                           WHERE source_kind = 'sec_form4' AND ${b.ticker} = ANY(tickers) AND published_at > now() - interval '14 days'`;
  const cluster = owners.length >= 2;
  const value = Number(b.value) || 0;
  return {
    ticker: b.ticker,
    event_type: "insider_buying",
    direction: "positive",
    confidence: 0.9,
    guidance_raised: false,
    guidance_lowered: false,
    stated_amount_usd: null,
    impact_if_unmeasured: cluster ? 0.6 : b.isCeoOrCfo ? 0.5 : 0.35,
    surprise_if_unmeasured: value >= 1_000_000 ? 0.9 : value >= 250_000 ? 0.7 : 0.5,
    is_rumor: false,
    is_analyst_action: false,
    is_press_release: false,
    reason: `${b.owner}${b.title ? ` (${b.title})` : ""} bought about $${Math.round(value).toLocaleString()} of ${b.ticker} stock on the open market (SEC Form 4).${
      cluster ? ` ${owners.length} different insiders have bought in the last 14 days.` : ""
    }`,
  };
}

function effectiveSourceKind(item: NewsRow, a: NewsAnalysis): SourceKind {
  if (item.source === "sec") return item.source_kind;
  if (a.is_rumor) return "rumor";
  if (a.is_analyst_action) return "analyst";
  if (a.is_press_release) return "press_release";
  return item.source_kind;
}

export async function scoreItem(item: NewsRow, ctx: ScoringContext): Promise<ScoredSignal[]> {
  const tradable: string[] = [];
  for (const t of item.tickers.slice(0, 5)) if (await isTradable(t)) tradable.push(t);
  if (!tradable.length) return [];

  // Gemini reads the news (Form 4 is parsed by code: the filing is already structured).
  let analyses: NewsAnalysis[] = [];
  let cost = 0;
  let model = "code";
  // The full text the AI read (an 8-K's filing text is fetched below), for code checks on its labels.
  let readText = `${item.headline}. ${item.summary ?? ""} ${item.body ?? ""}`;
  if (item.source_kind === "sec_form4") {
    const a = await insiderAnalysis(item);
    if (a) analyses = [a];
  } else {
    let body = item.body ?? "";
    let url = item.url;
    if (item.source === "sec" && !body) {
      const accession = item.id.replace("sec:", "");
      const cikRow = await sql`SELECT cik FROM cik_tickers WHERE ticker = ${tradable[0]} LIMIT 1`;
      if (cikRow[0]) {
        const t = await eightKText(cikRow[0].cik, accession).catch(() => null);
        if (t) {
          body = t.text;
          url = t.mainUrl;
          await sql`UPDATE news_items SET body = ${body.slice(0, 30000)}, url = ${url} WHERE id = ${item.id}`;
        }
      }
    }
    if (body && body !== item.body) readText += ` ${body}`;
    const earnings = await earningsNumbers(tradable[0], ctx.day.today);
    const res = await analyzeNews({
      job: ctx.job,
      headline: item.headline,
      body: body || item.summary || "",
      sourceKind: item.source_kind,
      publishedAt: new Date(item.published_at).toISOString(),
      tickers: tradable,
      itemCodes: item.item_codes ?? [],
      earningsContext: earningsContextText(earnings),
      lessons: ctx.lessons,
      customInstructions: ctx.rules.custom_instructions,
    });
    analyses = res.analyses.filter((a) => tradable.includes(a.ticker));
    cost = res.costUsd;
    model = res.model;
  }
  if (!analyses.length) return [];

  const tickers = analyses.map((a) => a.ticker);
  const [q, vols] = await Promise.all([quotes(tickers), avgVolumes(tickers)]);
  const published = new Date(item.published_at);
  const hours = effectiveHoursSince(published, ctx.now, ctx.day.all);
  const out: ScoredSignal[] = [];
  const costEach = cost / analyses.length;

  for (const a of analyses) {
    const quote = q[a.ticker];
    const vol = vols[a.ticker];
    const sourceKind = effectiveSourceKind(item, a);
    const { marketCap } = await companyProfile(a.ticker);
    let eventType: EventType = a.event_type;
    let direction = a.direction;
    let rejected: string | null = null;
    // Code confirms the strongest label: an "FDA approval / trial success" must say so in the text.
    if (eventType === "fda_approval" && !confirmsFdaEvent(`${readText} ${a.reason}`)) {
      eventType = "other";
      rejected = "Labelled an FDA approval, but the text shows no US FDA approval or Phase 3 success";
    }

    // Surprise: calculated from estimates when we have them, otherwise Gemini's judgment.
    let surprise = a.surprise_if_unmeasured;
    let surpriseMethod = "judged";
    let confidence = a.confidence;
    if (eventType === "earnings") {
      const e = await earningsNumbers(a.ticker, ctx.day.today);
      const es = e ? earningsSurprise({ ...e, guidanceRaised: a.guidance_raised }) : null;
      if (es) {
        surprise = es.surprise;
        surpriseMethod = "calculated";
        if (es.isMiss && !a.guidance_raised) {
          eventType = "bad_news";
          direction = "negative";
          rejected = `Earnings missed estimates (blended ${es.blendedPct.toFixed(1)}%)`;
        }
      } else {
        confidence = Math.min(confidence, 0.6);
      }
      if (a.guidance_lowered) {
        direction = "negative";
        rejected ??= "Guidance lowered";
      }
    }

    const base = ctx.impacts[eventType] ?? 0;
    const baseImpact = ctx.measuredEvents.has(eventType) ? base : (base + a.impact_if_unmeasured) / 2;
    const size = sizeFactor(a.stated_amount_usd, marketCap);
    const move = quote?.changePct ?? null;
    const moveInDirection = move === null ? null : direction === "negative" ? -move : move;
    const rvol = relativeVolume(quote?.dayVolumeFeed ?? null, vol?.feed ?? null, ctx.day.isOpen ? ctx.day.minutesSinceOpen : null);
    const factors: ScoreFactors = {
      impact: r3(baseImpact * size),
      surprise,
      confidence,
      sourceTrust: ctx.trust[sourceKind] ?? 0.5,
      freshness: freshness(hours),
      roomToMove: roomToMove(moveInDirection, ctx.tuning.room_start_pct),
      marketConfirmation: marketConfirmation(rvol, moveInDirection === null ? null : Math.max(0, -moveInDirection)),
      marketRegime: marketRegime(ctx.spy?.changePct ?? null),
      corroborationBonus: (await corroborated(a.ticker, item.source, item.id)) ? 0.1 : 0,
    };
    const buyable = direction === "positive" && BUYABLE_EVENTS.includes(eventType);
    const score = buyable ? combineScore(factors) : 0;

    if (!rejected) {
      if (direction === "negative") rejected = "Negative news (used to exit holdings, never to buy)";
      else if (!buyable) rejected = `Not a tradable event (${eventType}, ${direction})`;
      else if (score < ctx.tuning.threshold) rejected = `Score ${score.toFixed(2)} below threshold ${ctx.tuning.threshold.toFixed(2)}`;
    }
    const status = rejected ? "rejected" : "shortlisted";

    const ins = await sql`INSERT INTO signals (news_id, ticker, event_type, direction, impact, size_factor, surprise, surprise_method,
        confidence, source_kind, source_trust, freshness, room_to_move, market_confirmation, market_regime, corroboration_bonus,
        score, threshold, reason, factors_note, status, rejected_reason, price_at_signal, move_pct, spy_at_signal, model, cost_usd)
      VALUES (${item.id}, ${a.ticker}, ${eventType}, ${direction}, ${factors.impact}, ${size}, ${surprise}, ${surpriseMethod},
        ${confidence}, ${sourceKind}, ${factors.sourceTrust}, ${factors.freshness}, ${factors.roomToMove}, ${factors.marketConfirmation},
        ${factors.marketRegime}, ${factors.corroborationBonus}, ${score}, ${ctx.tuning.threshold}, ${a.reason},
        ${describeFactors(factors, score)}, ${status}, ${rejected}, ${quote?.price ?? null}, ${moveInDirection}, ${ctx.spy?.price ?? null},
        ${model}, ${costEach})
      RETURNING id`;
    out.push({ id: Number(ins[0].id), ticker: a.ticker, status, score, reason: a.reason });
  }
  return out;
}

/**
 * Scores unprocessed news from the last 24 hours, newest first. A small worker pool runs AI calls
 * in parallel, and no new item starts once the time budget is spent, so a job always finishes
 * inside the hosting time limit even when the AI is slow. Unfinished items wait for the next run.
 */
export async function processNews(job: string, opts: { maxItems?: number; concurrency?: number; budgetMs?: number } = {}) {
  const { maxItems = 40, concurrency = 3, budgetMs = 120_000 } = opts;
  const deadline = Date.now() + budgetMs;
  await sql`UPDATE news_items SET processed = TRUE WHERE processed = FALSE AND published_at < now() - interval '24 hours'`;
  const rows = (await sql`SELECT id, source, source_kind, url, headline, summary, body, published_at, tickers, item_codes, insider
                         FROM news_items WHERE processed = FALSE ORDER BY published_at DESC LIMIT ${maxItems}`) as NewsRow[];
  if (!rows.length) return { items: 0, done: 0, signals: 0, shortlisted: 0, errors: [] as string[] };
  const ctx = await scoringContext(job);
  let signals = 0;
  let shortlisted = 0;
  let done = 0;
  let next = 0;
  const errors: string[] = [];
  let rateLimited = false;

  const handle = async (item: NewsRow) => {
    try {
      // Skip a repeat article when every ticker already has a signal from the last 6 hours.
      if (item.source !== "sec") {
        const recent = await sql`SELECT DISTINCT ticker FROM signals WHERE ticker = ANY(${item.tickers}) AND created_at > now() - interval '6 hours'`;
        if (recent.length && recent.length >= Math.min(item.tickers.length, 5)) {
          await sql`UPDATE news_items SET processed = TRUE WHERE id = ${item.id}`;
          return;
        }
      }
      const s = await scoreItem(item, ctx);
      signals += s.length;
      shortlisted += s.filter((x) => x.status === "shortlisted").length;
      await sql`UPDATE news_items SET processed = TRUE WHERE id = ${item.id}`;
    } catch (e) {
      if (isRetryableAiError(e)) {
        // Rate limit or AI outage: leave the item for the next run and start no more this run.
        rateLimited = true;
        errors.push(`${item.id}: AI busy, retried next run`);
        return;
      }
      errors.push(`${item.id}: ${(e as Error).message.slice(0, 200)}`);
      // Marked processed so a failing item can't cost money on every run.
      await sql`UPDATE news_items SET processed = TRUE WHERE id = ${item.id}`.catch(() => {});
    } finally {
      done++;
    }
  };
  const worker = async () => {
    while (next < rows.length && Date.now() < deadline && !rateLimited) await handle(rows[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));
  return { items: rows.length, done, signals, shortlisted, errors };
}

export { etDate };
