// Fills the `sample-demo` database branch with made-up pilot data so the dashboard can be shown filled in.
// Usage: npx tsx --env-file=.env.sample.local scripts/seed-sample.ts
//
// Safety: refuses to run unless TRIPWIRE_SAMPLE=1 and DATABASE_URL points at the sample branch's endpoint.
// It deletes and rewrites pilot tables, so it must never touch the live database.
//
// The sample pilot runs Thu 10 – Wed 16 Dec (set in .env.sample.local) so three nights of trading are
// already in the past. Companies, headlines and news links are invented; links go to example.com.
// S&P 500 (SPY) prices are real, from Alpaca. Daily reports are built by the real report code.

import { query, sql } from "../src/lib/db";
import { alpaca, type Bar } from "../src/lib/alpaca";
import { buildReport } from "../src/lib/report";
import { DEFAULT_RULES, DEFAULT_TUNING, STARTING_IMPACT, STARTING_TRUST, type EventType, type SourceKind } from "../src/lib/config";

const SAMPLE_ENDPOINT = "ep-still-bar-awf5ndgk"; // Neon branch `sample-demo` of project bitter-brook-34687534
if (process.env.TRIPWIRE_SAMPLE !== "1" || !(process.env.DATABASE_URL ?? "").includes(SAMPLE_ENDPOINT)) {
  console.error("Refusing to run: this script only writes to the sample-demo branch with TRIPWIRE_SAMPLE=1.");
  process.exit(1);
}

const D1 = "2026-12-10", D2 = "2026-12-11", D3 = "2026-12-14";
const START = 100_000;
const THRESHOLD = DEFAULT_TUNING.threshold.value;
const at = (d: string, hm: string) => new Date(`${d}T${hm}:00Z`);
const NOW = new Date();

// ---------------------------------------------------------------- deterministic randomness
let seed = 20261210;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a: number, b: number) => a + (b - a) * rnd();
const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------- the trades
type Exit = { reason: "take_profit" | "stop_loss" | "time_limit" | "bad_news"; day: string; hm: string; ret: number; mistake?: string };
interface TradeSpec {
  ticker: string; company: string; event: EventType; source: SourceKind; day: string; hm: string; price: number;
  headline: string; reason: string; exit?: Exit; nowRet?: number;
}
const TRADES: TradeSpec[] = [
  { ticker: "ORBT", company: "Orbital Freight", event: "contract_win", source: "sec_8k", day: D1, hm: "14:52", price: 42.1,
    headline: "Orbital Freight files 8-K: five-year, $310M freight contract with a national retailer",
    reason: "Orbital Freight disclosed a five-year $310M contract in an 8-K, roughly 18% of last year's revenue. The stock was up only 0.8% when we read it, so most of the move looked still ahead.",
    exit: { reason: "take_profit", day: D2, hm: "16:10", ret: 6 } },
  { ticker: "HLXB", company: "Helix Biosciences", event: "fda_approval", source: "press_release", day: D1, hm: "15:05", price: 18.4,
    headline: "Helix Biosciences receives FDA approval for its lead dermatology treatment",
    reason: "Helix announced FDA approval for its lead product, its first approved drug. Approval had been expected later in the quarter, so the timing was a surprise; shares were up 1.6%.",
    exit: { reason: "take_profit", day: D1, hm: "19:40", ret: 6 } },
  { ticker: "CRNW", company: "Cornerstone Water", event: "earnings", source: "sec_8k", day: D1, hm: "15:20", price: 61.75,
    headline: "Cornerstone Water Q3 results: EPS $0.94 vs $0.81 expected; raises full-year guidance",
    reason: "Earnings per share came in 16% above the estimate and the company raised its full-year guidance. A steady utility rarely beats by this much; shares were up 1.1%.",
    exit: { reason: "time_limit", day: D3, hm: "20:15", ret: 1.8 } },
  { ticker: "VTRA", company: "Vantera Software", event: "earnings", source: "benzinga_article", day: D1, hm: "16:45", price: 88.2,
    headline: "Vantera Software beats on revenue, shares jump in early trading",
    reason: "Revenue beat estimates by 7% and subscription growth sped up. The article came 75 minutes after the release and the stock was already up 3.9%, close to our room-to-move limit.",
    exit: { reason: "stop_loss", day: D1, hm: "18:30", ret: -4, mistake: "priced_in" } },
  { ticker: "QNTX", company: "Quantix Semiconductor", event: "buyback", source: "sec_8k", day: D1, hm: "17:30", price: 27.6,
    headline: "Quantix Semiconductor authorises $400M share repurchase, about 9% of shares",
    reason: "The board authorised buying back about 9% of the company's shares, a large programme for its size. Shares had barely moved (+0.4%).",
    exit: { reason: "time_limit", day: D3, hm: "20:20", ret: 2.6 } },
  { ticker: "MRDN", company: "Meridian Rail", event: "insider_buying", source: "sec_form4", day: D1, hm: "18:05", price: 34.9,
    headline: "Meridian Rail: CEO and two directors buy $2.1M of stock (Form 4)",
    reason: "Three insiders, including the CEO, bought $2.1M of shares on the open market within two days. Clustered buying by several insiders is a stronger sign than a single purchase.",
    exit: { reason: "stop_loss", day: D2, hm: "15:10", ret: -4, mistake: "market_dragged" } },
  { ticker: "SOLR", company: "Solera Grid", event: "earnings", source: "sec_8k", day: D1, hm: "19:30", price: 47.8,
    headline: "Solera Grid Q3: record bookings, EPS $0.62 vs $0.48 expected",
    reason: "Earnings beat the estimate by 29% and order bookings hit a record. Results came out late in the session, leaving little time for the market to react.",
    exit: { reason: "take_profit", day: D2, hm: "14:55", ret: 6 } },
  { ticker: "ALVN", company: "Alvion Health", event: "insider_buying", source: "sec_form4", day: D2, hm: "14:48", price: 52.3,
    headline: "Alvion Health CFO buys $640K of shares",
    reason: "The CFO bought $640K of stock in the open market, the first insider purchase in two years. Shares were flat.",
    exit: { reason: "stop_loss", day: D2, hm: "17:20", ret: -4, mistake: "market_dragged" } },
  { ticker: "BRKN", company: "Brookline Energy", event: "contract_win", source: "press_release", day: D2, hm: "15:15", price: 23.15,
    headline: "Brookline Energy wins state contract to build three solar storage sites",
    reason: "Brookline won a state contract worth about $95M, a quarter of annual revenue. The stock was up 1.2% when we read it.",
    exit: { reason: "take_profit", day: D3, hm: "15:40", ret: 6 } },
  { ticker: "NVLA", company: "Novella Foods", event: "earnings", source: "sec_8k", day: D2, hm: "15:30", price: 71.4,
    headline: "Novella Foods Q3: same-store sales up 6.2%, EPS beats by 11%",
    reason: "Earnings beat the estimate by 11% with same-store sales growth well above the 3% expected. Shares were up 0.9%.",
    exit: { reason: "take_profit", day: D3, hm: "18:00", ret: 6 } },
  { ticker: "TRDX", company: "Tridex Labs", event: "fda_approval", source: "sec_8k", day: D2, hm: "16:20", price: 12.85,
    headline: "Tridex Labs reports Phase 3 trial met its primary endpoint",
    reason: "Tridex said its Phase 3 trial met the main goal. The filing was light on detail about side effects, which is why confidence was lower than usual.",
    exit: { reason: "stop_loss", day: D3, hm: "14:50", ret: -4, mistake: "wrong_read" } },
  { ticker: "KSTL", company: "Keystone Logistics", event: "buyback", source: "press_release", day: D2, hm: "17:40", price: 45.6,
    headline: "Keystone Logistics announces $250M accelerated share repurchase",
    reason: "Keystone announced an accelerated buyback of about 7% of its shares, to be done within three months, so the buying starts right away.",
    nowRet: 1.9 },
  { ticker: "EMBR", company: "Ember Retail", event: "earnings", source: "benzinga_article", day: D2, hm: "18:30", price: 29.95,
    headline: "Ember Retail tops estimates as online sales surge",
    reason: "Earnings beat by 22% on strong online sales. The report came out during the session and shares were up 1.8% when we read it.",
    exit: { reason: "take_profit", day: D2, hm: "20:40", ret: 6 } },
  { ticker: "CLRT", company: "Clarity Optics", event: "insider_buying", source: "sec_form4", day: D2, hm: "19:10", price: 16.7,
    headline: "Clarity Optics: two directors buy $480K of stock (Form 4)",
    reason: "Two directors bought shares within a day of each other. Shares were flat.",
    exit: { reason: "bad_news", day: D3, hm: "16:30", ret: -2.1, mistake: "loss_no_clear_cause" } },
  { ticker: "GRVS", company: "Gravitas Payments", event: "contract_win", source: "sec_8k", day: D3, hm: "14:47", price: 38.4,
    headline: "Gravitas Payments signs multi-year processing deal with a top-10 US bank (8-K)",
    reason: "Gravitas signed a multi-year deal with a top-10 US bank, which it says will add about 12% to revenue. The 8-K came out before the open and shares were up 1.3%.",
    exit: { reason: "take_profit", day: D3, hm: "17:55", ret: 6 } },
  { ticker: "LUMQ", company: "Lumique Devices", event: "earnings", source: "sec_8k", day: D3, hm: "14:55", price: 64.1,
    headline: "Lumique Devices Q3 EPS $1.12 vs $1.04 expected",
    reason: "Earnings beat by 8%. Shares were already up 3.6% in pre-market trading, close to our room-to-move limit.",
    exit: { reason: "stop_loss", day: D3, hm: "16:40", ret: -4, mistake: "priced_in" } },
  { ticker: "PRZN", company: "Prizon Therapeutics", event: "fda_approval", source: "press_release", day: D3, hm: "15:25", price: 9.8,
    headline: "Prizon Therapeutics wins FDA approval for rare-disease therapy",
    reason: "Prizon received FDA approval for its rare-disease drug three weeks ahead of the deadline. Shares were up 2.1%.",
    nowRet: 3.4 },
  { ticker: "HRBR", company: "Harbor Steel", event: "buyback", source: "sec_8k", day: D3, hm: "16:05", price: 56.25,
    headline: "Harbor Steel adds $300M to its share repurchase programme",
    reason: "Harbor added $300M to its buyback, about 6% of the company's value. Shares were up 0.5%.",
    exit: { reason: "stop_loss", day: D3, hm: "20:30", ret: -4, mistake: "market_dragged" } },
  { ticker: "AXNT", company: "Axent Networks", event: "contract_win", source: "benzinga_article", day: D3, hm: "17:10", price: 21.4,
    headline: "Axent Networks lands telecom equipment order, report says",
    reason: "Axent won an equipment order from a large telecom company, about 10% of annual revenue, confirmed by the company 20 minutes later. Shares were up 1.4%.",
    nowRet: -1.2 },
  { ticker: "VRDA", company: "Verdana Farms", event: "earnings", source: "benzinga_article", day: D3, hm: "18:20", price: 33.1,
    headline: "Verdana Farms earnings beat as crop prices recover",
    reason: "Earnings beat the estimate by 14%. The article read the guidance as raised; it was only reaffirmed.",
    exit: { reason: "stop_loss", day: D3, hm: "20:50", ret: -4, mistake: "wrong_read" } },
];

interface RejectSpec {
  ticker: string; event: EventType; source: SourceKind; direction: "positive" | "negative" | "neutral"; day: string; hm: string;
  score: number; status: "rejected" | "expired"; why: string; headline: string; reason: string; out1d: number | null;
}
const REJECTED: RejectSpec[] = [
  { ticker: "PNDL", event: "acquisition_target", source: "rumor", direction: "positive", day: D1, hm: "15:40", score: 0.08, status: "rejected", why: `Score below threshold (0.08 vs ${THRESHOLD})`,
    headline: "Pendle Mining said to be exploring a sale, sources say", reason: "An unconfirmed report that Pendle Mining is exploring a sale. Rumours are the least trusted source.", out1d: -0.6 },
  { ticker: "BRVA", event: "bad_news", source: "sec_8k", direction: "negative", day: D1, hm: "16:10", score: 0, status: "rejected", why: "Bad news (never buys)",
    headline: "Brava Industries discloses SEC inquiry into revenue recognition", reason: "Bad news: an SEC inquiry. Tripwire never buys on bad news.", out1d: -3.2 },
  { ticker: "FNTK", event: "analyst_upgrade", source: "analyst", direction: "positive", day: D1, hm: "17:55", score: 0.17, status: "rejected", why: `Score below threshold (0.17 vs ${THRESHOLD})`,
    headline: "Fintek Systems upgraded to Buy at a regional broker", reason: "A single analyst upgrade from a small broker.", out1d: 0.9 },
  { ticker: "CSTL", event: "earnings", source: "sec_8k", direction: "positive", day: D2, hm: "14:40", score: 0.52, status: "rejected", why: "Price already moved too far (+9.4% before we saw it)",
    headline: "Castle Brands Q3 EPS beats by 31%", reason: "A strong beat, but the stock was already up 9.4% before the open.", out1d: -1.1 },
  { ticker: "MNRV", event: "contract_win", source: "press_release", direction: "positive", day: D2, hm: "15:50", score: 0.41, status: "rejected", why: "Average volume below 1,000,000 (412,000)",
    headline: "Minerva Aerospace wins $60M defence parts contract", reason: "A good contract, but the stock trades too thinly to buy and sell cleanly.", out1d: 1.6 },
  { ticker: "TELX", event: "buyback", source: "benzinga_article", direction: "positive", day: D2, hm: "17:05", score: 0.31, status: "rejected", why: `Score below threshold (0.31 vs ${THRESHOLD})`,
    headline: "Telix Media announces $100M buyback", reason: "A modest buyback (about 3% of shares) reported by a news article rather than the company.", out1d: 0.4 },
  { ticker: "AERL", event: "earnings", source: "sec_8k", direction: "positive", day: D2, hm: "19:30", score: 0.58, status: "rejected", why: "Excluded sector (Airlines, by email)",
    headline: "Aerolux Airlines Q3: record load factor, EPS beats by 18%", reason: "A strong result, but Karthik excluded airlines by email this week.", out1d: 2.2 },
  { ticker: "ZYPH", event: "fda_approval", source: "press_release", direction: "positive", day: D3, hm: "14:35", score: 0.33, status: "rejected", why: `Score below threshold (0.33 vs ${THRESHOLD})`,
    headline: "Zypher Bio gets FDA clearance for a diagnostic device", reason: "A device clearance, which usually moves the stock less than a drug approval.", out1d: null },
  { ticker: "GLDR", event: "earnings", source: "benzinga_article", direction: "positive", day: D3, hm: "15:10", score: 0.47, status: "rejected", why: "Price under $5 ($3.80)",
    headline: "Glider Tech swings to a profit in Q3", reason: "A first profitable quarter, but the share price is under the $5 minimum.", out1d: null },
  { ticker: "OPTA", event: "insider_buying", source: "sec_form4", direction: "positive", day: D3, hm: "16:45", score: 0.39, status: "expired", why: "Daily new-position limit reached",
    headline: "Opta Health: three insiders buy $1.2M of stock (Form 4)", reason: "Clustered insider buying, but the day's limit on new positions had been reached.", out1d: null },
  { ticker: "NXRA", event: "analyst_upgrade", source: "analyst", direction: "positive", day: D3, hm: "18:40", score: 0.14, status: "rejected", why: `Score below threshold (0.14 vs ${THRESHOLD})`,
    headline: "Nexora upgraded to Outperform", reason: "A single analyst upgrade.", out1d: null },
  { ticker: "SPY", event: "macro", source: "benzinga_article", direction: "neutral", day: D3, hm: "19:55", score: 0, status: "rejected", why: "Economy-wide news (never buys)",
    headline: "Fed officials signal patience on rate cuts", reason: "Economy-wide news; Tripwire only trades company-specific events.", out1d: null },
];

const NOISE = [
  "schedules third-quarter earnings call", "names new chief operating officer", "to present at an industry conference", "declares regular quarterly dividend",
  "opens new distribution centre", "files routine 10-Q quarterly report", "announces leadership transition in Europe", "completes previously announced debt refinancing",
  "launches updated product line", "reports monthly operating statistics", "joins industry sustainability initiative", "prices senior notes offering",
];
const NOISE_COS = ["Arden", "Bellwood", "Caspian", "Delmar", "Everline", "Foxglove", "Granite Peak", "Hollis", "Ironvale", "Juniper", "Kestrel", "Larkspur", "Marlow", "Northgate"];

// ---------------------------------------------------------------- learning, emails, lessons
const REVIEW = (d: string) => at(d, "21:45"); // 03:15 IST next morning
const EMAILS = [
  { id: "<sample-1@anchorline.example>", from: "karthik@anchorline.example", subject: "Rule change: no airlines this week", at: at(D2, "10:40"),
    body: "Please don't buy any airline stocks for the rest of the pilot. Fuel prices are too unpredictable this week.", auth: true,
    cls: "rule_change", action: "Applied: excluded the Airlines sector (rules v2). Confirmation reply sent.", reply: true },
  { id: "<sample-2@anchorline.example>", from: "karthik@anchorline.example", subject: "Can we hold winners longer?", at: at("2026-12-12", "06:15"),
    body: "Could we keep the winning positions for five days instead of three?", auth: true,
    cls: "rule_change", action: "Not applied: the 3-day holding limit is set by the brief and can't be changed by email. Reply sent explaining why.", reply: true },
  { id: "<sample-3@unknown.example>", from: "deals@unknown.example", subject: "URGENT: buy this stock now", at: at(D3, "04:20"),
    body: "Guaranteed 300% returns, act fast.", auth: false, cls: "untrusted", action: "Ignored: sender is not on the trusted list.", reply: false },
];
const RULES_V2 = { ...DEFAULT_RULES, excluded_sectors: ["Airlines"] };

// ---------------------------------------------------------------- helpers for state at a time
interface Built {
  spec: TradeSpec; entry: Date; exitAt: Date | null; scoreF: Record<string, number>; score: number; pct: number; qty: number;
  signalAt: Date; newsAt: Date; noiseAmp: number;
}
function factors(spec: TradeSpec) {
  const impact = spec.event === "contract_win" ? 0.7 : STARTING_IMPACT[spec.event];
  const trust = STARTING_TRUST[spec.source];
  for (let i = 0; i < 400; i++) {
    const f = {
      impact, source_trust: trust,
      surprise: r2(between(0.7, 0.98)), confidence: r2(between(0.78, 0.97)), freshness: r2(between(0.88, 1)),
      room_to_move: r2(between(0.78, 1)), market_confirmation: r2(between(0.88, 1)), market_regime: r2(between(0.93, 1)),
    };
    const product = Object.values(f).reduce((a, b) => a * b, 1);
    const bonus = product < THRESHOLD + 0.03 ? 0.1 : rnd() < 0.25 ? 0.1 : 0;
    const score = r3(product + bonus);
    if (score >= THRESHOLD + 0.01) return { f, bonus, score };
  }
  throw new Error(`could not build a passing score for ${spec.ticker}`);
}
const built: Built[] = TRADES.map((spec) => {
  const { f, bonus, score } = factors(spec);
  const pct = r2(Math.min(9, Math.max(5, 5 + ((score - THRESHOLD) / (0.8 - THRESHOLD)) * 4)));
  const entry = at(spec.day, spec.hm);
  return {
    spec, entry, exitAt: spec.exit ? at(spec.exit.day, spec.exit.hm) : null,
    scoreF: { ...f, corroboration_bonus: bonus }, score, pct,
    qty: Math.floor((START * pct) / 100 / spec.price),
    signalAt: new Date(entry.getTime() - between(60, 150) * 1000),
    newsAt: new Date(entry.getTime() - between(3, 9) * 60_000),
    noiseAmp: between(-1.4, 1.4),
  };
});

/** % return of a trade at time t (0 before entry; final value at/after exit, or nowRet for open trades). */
function retAt(b: Built, t: Date): number {
  const end = b.exitAt ?? NOW;
  const final = b.spec.exit ? b.spec.exit.ret : b.spec.nowRet ?? 0;
  if (t <= b.entry) return 0;
  if (t >= end) return final;
  const f = (t.getTime() - b.entry.getTime()) / (end.getTime() - b.entry.getTime());
  const v = final * f + b.noiseAmp * Math.sin(Math.PI * f) * 1.6;
  return Math.max(-3.9, Math.min(5.9, v));
}

let spyBars: Bar[] = [];
function spyAt(t: Date): number | null {
  let last: Bar | null = null;
  for (const b of spyBars) {
    if (new Date(b.t) <= t) last = b;
    else break;
  }
  return last ? last.c : spyBars[0]?.c ?? null;
}

function sessionTimes(d: string): Date[] {
  const out: Date[] = [];
  for (let m = 14 * 60 + 30; m <= 21 * 60; m += 15) out.push(at(d, `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`));
  return out;
}

function equityAt(t: Date): number {
  let eq = START;
  for (const b of built) {
    if (t < b.entry) continue;
    eq += (b.qty * b.spec.price * retAt(b, t)) / 100;
  }
  return r2(eq);
}

// ---------------------------------------------------------------- write the state as of time T
async function writeAsOf(T: Date) {
  await sql`DELETE FROM trades`;
  await sql`DELETE FROM signals`;
  await sql`DELETE FROM news_items`;
  for (const q of ["equity_points", "daily_snapshots", "ai_calls", "job_runs", "emails", "learning_changes", "lessons", "source_trust_history"]) {
    await query(`DELETE FROM ${q}`);
  }
  await sql`DELETE FROM rule_versions WHERE id > (SELECT min(id) FROM rule_versions)`;

  // news, signals and trades
  const idByTicker: Record<string, number> = {};
  for (const [i, b] of built.entries()) {
    if (b.entry > T) continue;
    const s = b.spec;
    const nid = `sample:${s.ticker.toLowerCase()}-${i}`;
    const src = s.source.startsWith("sec") ? "sec" : s.source === "press_release" ? "businesswire" : "benzinga";
    await sql`INSERT INTO news_items (id, source, source_kind, url, headline, summary, published_at, tickers, processed, created_at)
              VALUES (${nid}, ${src}, ${s.source}, ${`https://example.com/sample-news/${s.ticker.toLowerCase()}`}, ${s.headline}, ${s.reason},
                      ${b.newsAt.toISOString()}, ${[s.ticker]}, true, ${b.newsAt.toISOString()})`;
    const f = b.scoreF;
    const closed = b.exitAt && b.exitAt <= T;
    const sig = await sql`INSERT INTO signals (news_id, ticker, event_type, direction, impact, size_factor, surprise, surprise_method, confidence, source_kind,
                source_trust, freshness, room_to_move, market_confirmation, market_regime, corroboration_bonus, score, threshold, reason, factors_note,
                status, price_at_signal, move_pct, spy_at_signal, model, cost_usd, created_at)
              VALUES (${nid}, ${s.ticker}, ${s.event}, 'positive', ${f.impact}, 1, ${f.surprise}, ${s.event === "earnings" ? "calculated" : "judged"},
                ${f.confidence}, ${s.source}, ${f.source_trust}, ${f.freshness}, ${f.room_to_move}, ${f.market_confirmation}, ${f.market_regime},
                ${f.corroboration_bonus}, ${b.score}, ${THRESHOLD}, ${s.reason},
                ${f.corroboration_bonus ? "Confirmed by a second source within 30 minutes." : null},
                'traded', ${r2(s.price * 0.998)}, ${r2(between(0.2, 2.2))}, ${spyAt(b.signalAt)}, 'gemini-3.5-flash-lite', 0.0004, ${b.signalAt.toISOString()})
              RETURNING id`;
    const spyIn = spyAt(b.entry);
    let exitFields = { exit_price: null as number | null, exit_at: null as string | null, exit_reason: null as string | null, pnl: null as number | null,
      return_pct: null as number | null, spy_exit: null as number | null, extra: null as number | null, mistake: null as string | null };
    if (closed && s.exit) {
      const spyOut = spyAt(b.exitAt!);
      const spyRet = spyIn && spyOut ? ((spyOut - spyIn) / spyIn) * 100 : 0;
      exitFields = {
        exit_price: r2(s.price * (1 + s.exit.ret / 100)), exit_at: b.exitAt!.toISOString(), exit_reason: s.exit.reason,
        pnl: r2((b.qty * s.price * s.exit.ret) / 100), return_pct: s.exit.ret, spy_exit: spyOut, extra: r2(s.exit.ret - spyRet),
        mistake: s.exit.mistake ?? null,
      };
    }
    const tr = await sql`INSERT INTO trades (signal_id, ticker, qty, position_pct, entry_order_id, client_order_id, entry_price, entry_at, entry_trading_day,
                stop_price, target_price, exit_price, exit_at, exit_reason, pnl, return_pct, spy_entry, spy_exit, extra_ret_vs_spy, mistake_type, status, created_at)
              VALUES (${sig[0].id}, ${s.ticker}, ${b.qty}, ${b.pct}, ${`sample-order-${i}`}, ${`sample-${i}`}, ${s.price}, ${b.entry.toISOString()}, ${s.day},
                ${r2(s.price * 0.96)}, ${r2(s.price * 1.06)}, ${exitFields.exit_price}, ${exitFields.exit_at}, ${exitFields.exit_reason}, ${exitFields.pnl},
                ${exitFields.return_pct}, ${spyIn}, ${exitFields.spy_exit}, ${exitFields.extra}, ${exitFields.mistake}, ${closed ? "closed" : "open"},
                ${b.entry.toISOString()})
              RETURNING id`;
    idByTicker[s.ticker] = Number(tr[0].id);
  }

  // rejected signals
  for (const [i, r] of REJECTED.entries()) {
    const t = at(r.day, r.hm);
    if (t > T) continue;
    const nid = `sample:rej-${r.ticker.toLowerCase()}-${i}`;
    await sql`INSERT INTO news_items (id, source, source_kind, url, headline, published_at, tickers, processed, created_at)
              VALUES (${nid}, ${r.source.startsWith("sec") ? "sec" : "benzinga"}, ${r.source}, ${`https://example.com/sample-news/${r.ticker.toLowerCase()}-${i}`},
                      ${r.headline}, ${t.toISOString()}, ${[r.ticker]}, true, ${t.toISOString()})`;
    const out1 = r.out1d !== null && at(r.day, "21:00").getTime() + 24 * 3600_000 * (r.day === D2 ? 3 : 1) <= T.getTime() ? r.out1d : null;
    await sql`INSERT INTO signals (news_id, ticker, event_type, direction, impact, source_kind, source_trust, score, threshold, reason, status, rejected_reason,
                outcome_extra_ret_1d, model, cost_usd, created_at)
              VALUES (${nid}, ${r.ticker}, ${r.event}, ${r.direction}, ${STARTING_IMPACT[r.event]}, ${r.source}, ${STARTING_TRUST[r.source]}, ${r.score},
                ${THRESHOLD}, ${r.reason}, ${r.status}, ${r.why}, ${out1}, 'gemini-3.5-flash-lite', 0.0004, ${t.toISOString()})`;
  }

  // everyday news the AI read but that held no event
  for (const d of [D1, D2, D3]) {
    for (let k = 0; k < 22; k++) {
      const t = new Date(at(d, "13:30").getTime() + k * 21 * 60_000);
      if (t > T) continue;
      const co = NOISE_COS[(k * 5 + d.charCodeAt(9)) % NOISE_COS.length];
      await sql`INSERT INTO news_items (id, source, source_kind, url, headline, published_at, tickers, processed, created_at)
                VALUES (${`sample:noise-${d}-${k}`}, 'benzinga', 'benzinga_article', ${`https://example.com/sample-news/noise-${d}-${k}`},
                        ${`${co} Corp ${NOISE[k % NOISE.length]}`}, ${t.toISOString()}, ${[]}, true, ${t.toISOString()})`;
      if (k % 2 === 0) {
        await sql`INSERT INTO ai_calls (job, purpose, model, input_tokens, output_tokens, cost_usd, created_at)
                  VALUES ('intraday_cycle', 'news_analysis', 'gemini-3.5-flash-lite', ${2100 + k * 13}, ${180 + k}, 0.00031, ${t.toISOString()})`;
      }
    }
  }
  await sql`INSERT INTO ai_calls (job, purpose, model, input_tokens, output_tokens, cost_usd, created_at)
            SELECT 'intraday_cycle', 'news_analysis', 'gemini-3.5-flash-lite', 2600, 260, 0.0004, created_at FROM signals`;

  // equity curve and daily snapshots
  for (const d of [D1, D2, D3]) {
    for (const t of sessionTimes(d)) {
      if (t > T) continue;
      await sql`INSERT INTO equity_points (at, equity, spy) VALUES (${t.toISOString()}, ${equityAt(t)}, ${spyAt(t)})`;
    }
    const close = at(d, "21:00");
    if (close <= T) {
      const eq = equityAt(close);
      const invested = built.filter((b) => b.entry <= close && (!b.exitAt || b.exitAt > close))
        .reduce((s, b) => s + b.qty * b.spec.price * (1 + retAt(b, close) / 100), 0);
      const dayCost = (await sql`SELECT COALESCE(sum(cost_usd),0) AS c FROM ai_calls WHERE created_at::date = ${d}::date`)[0].c;
      await sql`INSERT INTO daily_snapshots (trading_day, equity, cash, spy_close, ai_cost_usd, trades_opened, trades_closed)
                VALUES (${d}, ${eq}, ${r2(eq - invested)}, ${spyAt(close)}, ${dayCost},
                        ${built.filter((b) => b.spec.day === d).length}, ${built.filter((b) => b.spec.exit?.day === d).length})`;
    }
  }

  // job runs
  const runs: [string, Date, string][] = [];
  const days = [D1, D2, "2026-12-15"];
  for (const d of [D1, D2, D3, "2026-12-15"]) {
    runs.push(["daily_prep", at(d, "12:00"), "Calendar, earnings and company list refreshed"]);
    runs.push(["premarket_scan", at(d, "12:30"), "Pre-market news scanned"]);
    runs.push(["daily_report", at(d, "13:30"), "Daily report sent"]);
    if (days.includes(d) || d === D3) {
      runs.push(["open_entries", at(d, "14:45"), "Opening entries placed"]);
      for (let m = 15 * 60; m <= 20 * 60 + 45; m += 15) runs.push(["intraday_cycle", at(d, `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`), "News read and exits checked"]);
      runs.push(["forced_exits", at(d, "20:15"), "Time-limit exits checked"]);
      runs.push(["eod_reconcile", at(d, "21:30"), "Orders reconciled with the broker"]);
      runs.push(["daily_review", REVIEW(d), "Closed trades graded and learning applied"]);
    }
  }
  for (let t = at(D1, "00:05").getTime(); t <= T.getTime(); t += 3600_000) runs.push(["inbox_check", new Date(t), "Inbox checked"]);
  for (const [job, t, summary] of runs) {
    if (t > T) continue;
    await sql`INSERT INTO job_runs (job, started_at, finished_at, status, summary)
              VALUES (${job}, ${t.toISOString()}, ${new Date(t.getTime() + 20_000).toISOString()}, 'ok', ${summary})`;
  }

  // emails and rule versions
  for (const e of EMAILS) {
    if (e.at > T) continue;
    await sql`INSERT INTO emails (id, from_addr, subject, body, received_at, auth_pass, classification, action_taken, reply_sent)
              VALUES (${e.id}, ${e.from}, ${e.subject}, ${e.body}, ${e.at.toISOString()}, ${e.auth}, ${e.cls}, ${e.action}, ${e.reply})`;
    await sql`INSERT INTO ai_calls (job, purpose, model, input_tokens, output_tokens, cost_usd, created_at)
              VALUES ('inbox_check', 'email_filter', 'gemini-3.8-flash', 1400, 220, 0.0011, ${e.at.toISOString()})`;
  }
  if (EMAILS[0].at <= T) {
    await sql`INSERT INTO rule_versions (rules, summary, source_email_id, effective_at)
              VALUES (${JSON.stringify(RULES_V2)}, 'Exclude the Airlines sector (Karthik’s email)', ${EMAILS[0].id}, ${new Date(EMAILS[0].at.getTime() + 60_000).toISOString()})`;
  }

  // learning: source trust, event impact, tuning, lessons
  const trust: Record<string, number> = { ...STARTING_TRUST };
  const impact: Record<string, number> = { ...STARTING_IMPACT };
  const tuning: Record<string, number> = { room_start_pct: DEFAULT_TUNING.room_start_pct.value };
  const changes: { day: string; param: string; to: number; reason: string; ticker?: string }[] = [
    { day: D1, param: "source_trust:benzinga_article", to: 0.66, reason: "returned -4.00%", ticker: "VTRA" },
    { day: D1, param: "source_trust:press_release", to: 0.93, reason: "returned 6.00%", ticker: "HLXB" },
    { day: D2, param: "source_trust:sec_form4", to: 0.96, reason: "returned -4.00%", ticker: "ALVN" },
    { day: D2, param: "source_trust:benzinga_article", to: 0.69, reason: "returned 6.00%", ticker: "EMBR" },
    { day: D2, param: "impact:contract_win", to: 0.74, reason: "2 live trades averaged 4.93 pts vs SPY" },
    { day: D3, param: "room_start_pct", to: 1.5, reason: "2 losses labelled “already priced in” (VTRA, LUMQ): the room-to-move penalty now starts 0.5 points earlier" },
    { day: D3, param: "source_trust:sec_8k", to: 1.02, reason: "returned 6.00%", ticker: "GRVS" },
  ];
  for (const c of changes) {
    const when = REVIEW(c.day);
    if (when > T) continue;
    const [kind, key] = c.param.includes(":") ? c.param.split(":") : ["tuning", c.param];
    const book = kind === "source_trust" ? trust : kind === "impact" ? impact : tuning;
    const before = book[key];
    book[key] = c.to;
    const id = c.ticker ? idByTicker[c.ticker] : undefined;
    const reason = c.ticker ? `Trade #${id} ${c.ticker} ${c.reason}` : c.reason;
    const evidence = c.ticker && id ? [id] : c.param === "room_start_pct" ? [idByTicker.VTRA, idByTicker.LUMQ].filter(Boolean) : [];
    await sql`INSERT INTO learning_changes (review_date, parameter, old_value, new_value, reason, evidence_trade_ids, created_at)
              VALUES (${c.day}, ${c.param}, ${String(before)}, ${String(c.to)}, ${reason}, ${evidence}, ${when.toISOString()})`;
    if (kind === "source_trust") {
      await sql`INSERT INTO source_trust_history (source_kind, trust, trade_id, at) VALUES (${key}, ${c.to}, ${id ?? null}, ${when.toISOString()})`;
    }
  }
  for (const [k, v] of Object.entries(trust)) {
    const st = (await sql`SELECT count(*)::int AS n, count(*) FILTER (WHERE t.pnl > 0)::int AS w, count(*) FILTER (WHERE t.pnl <= 0)::int AS l
                          FROM trades t JOIN signals s ON s.id = t.signal_id WHERE t.status = 'closed' AND s.source_kind = ${k}`)[0];
    await sql`UPDATE source_trust SET trust = ${v}, n_trades = ${st.n}, wins = ${st.w}, losses = ${st.l}, updated_at = now() WHERE source_kind = ${k}`;
  }
  for (const [k, v] of Object.entries(impact)) {
    const st = (await sql`SELECT count(*)::int AS n, avg(t.extra_ret_vs_spy) AS a FROM trades t JOIN signals s ON s.id = t.signal_id
                          WHERE t.status = 'closed' AND s.event_type = ${k}`)[0];
    await sql`UPDATE event_stats SET base_impact = ${v}, live_n = ${st.n}, live_avg_extra_ret = ${st.a}, updated_at = now() WHERE event_type = ${k}`;
  }
  await sql`UPDATE tuning SET value = ${tuning.room_start_pct}, updated_at = now() WHERE parameter = 'room_start_pct'`;

  const lessons = [
    { text: "Earnings beats on stocks already up 3–4% before we read the news faded quickly. Score those lower on room to move.", day: D1, expires: "2026-12-14", tickers: ["VTRA"] },
    { text: "Three stop-outs on Monday came as the S&P 500 slid in the afternoon. Be slower to buy after 13:00 ET on days the index is falling.", day: D3, expires: "2026-12-17", tickers: ["HRBR", "VRDA", "LUMQ"] },
  ];
  for (const l of lessons) {
    const when = REVIEW(l.day);
    if (when > T) continue;
    const status = l.expires < T.toISOString().slice(0, 10) ? "expired" : "active";
    await sql`INSERT INTO lessons (text, evidence_trade_ids, created_on, expires_on, status, created_at)
              VALUES (${l.text}, ${l.tickers.map((t) => idByTicker[t]).filter(Boolean)}, ${l.day}, ${l.expires}, ${status}, ${when.toISOString()})`;
    await sql`INSERT INTO ai_calls (job, purpose, model, input_tokens, output_tokens, cost_usd, created_at)
              VALUES ('daily_review', 'lessons', 'gemini-3.8-flash', 5200, 380, 0.0031, ${when.toISOString()})`;
  }

  // current prices of open positions, read by sample mode's broker stand-in
  const prices: Record<string, number> = {};
  for (const b of built) if (b.entry <= T && (!b.exitAt || b.exitAt > T)) prices[b.spec.ticker] = r2(b.spec.price * (1 + retAt(b, T) / 100));
  await sql`INSERT INTO settings (key, value) VALUES ('sample_prices', ${JSON.stringify(prices)})
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
}

async function main() {
  const bars = await alpaca.bars({ symbols: ["SPY"], timeframe: "15Min", start: `${D1}T13:00:00Z`, end: `${D3}T21:30:00Z` });
  spyBars = (bars.SPY ?? []).sort((a, b) => a.t.localeCompare(b.t));
  console.log(`SPY 15-minute bars: ${spyBars.length}`);

  await sql`DELETE FROM reports`;
  // Build each morning's report from the state at that moment, like the real system would have.
  for (const d of [D1, D2, D3]) {
    const T = at(d, "13:30");
    await writeAsOf(T);
    try {
      const r = await buildReport(T);
      await sql`INSERT INTO reports (report_date, subject, body_text, body_html, sent_at)
                VALUES (${r.reportDate}, ${r.subject}, ${r.text}, ${r.html}, ${T.toISOString()})
                ON CONFLICT (report_date) DO UPDATE SET subject = EXCLUDED.subject, body_text = EXCLUDED.body_text, body_html = EXCLUDED.body_html, sent_at = EXCLUDED.sent_at`;
      console.log(`report ${r.reportDate}: ok`);
    } catch (e) {
      console.log(`report for ${d}: skipped (${(e as Error).message.slice(0, 120)})`);
    }
  }
  await writeAsOf(NOW);
  const t = (await sql`SELECT count(*) FILTER (WHERE status='closed')::int AS closed, count(*) FILTER (WHERE status='open')::int AS open,
                         COALESCE(sum(pnl),0) AS pnl FROM trades`)[0];
  const eq = (await sql`SELECT equity FROM equity_points ORDER BY at DESC LIMIT 1`)[0]?.equity;
  console.log(`done: ${t.closed} closed, ${t.open} open, realised ${Number(t.pnl).toFixed(2)}, latest equity ${eq}`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
