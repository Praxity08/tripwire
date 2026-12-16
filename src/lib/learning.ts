// Nightly learning loop (ARCHITECTURE.md section 3). Grades the day, makes small bounded changes,
// logs every change with its evidence, and undoes changes that made results worse.

import { alpaca, type Bar } from "./alpaca";
import { writeLessons } from "./ai";
import type { EventType, SourceKind, TuningKey } from "./config";
import { sql } from "./db";
import {
  adjustRoomStart,
  adjustStop,
  adjustTarget,
  adjustThreshold,
  blendImpact,
  classifyTrade,
  shouldRevert,
  updatedTrust,
  MISTAKE_LABELS,
  type MistakeType,
} from "./learning-rules";
import { dayInfo, sessionsAfter, type DayInfo } from "./market";
import { activeLessons, getRules, getTuningRows, setTuning } from "./state";

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r4 = (v: number) => Math.round(v * 10000) / 10000;

async function logChange(day: string, parameter: string, oldV: unknown, newV: unknown, reason: string, ids: number[] = []) {
  await sql`INSERT INTO learning_changes (review_date, parameter, old_value, new_value, reason, evidence_trade_ids)
            VALUES (${day}, ${parameter}, ${String(oldV)}, ${String(newV)}, ${reason}, ${ids})`;
}

async function dailyBars(symbols: string[], start: string): Promise<Record<string, Bar[]>> {
  if (!symbols.length) return {};
  return alpaca.bars({ symbols: [...new Set([...symbols, "SPY"])], timeframe: "1Day", start });
}
const barOn = (bars: Bar[] | undefined, date: string) => bars?.find((b) => b.t.slice(0, 10) === date);
const barsAfter = (bars: Bar[] | undefined, date: string, until: string | null) =>
  (bars ?? []).filter((b) => b.t.slice(0, 10) > date && (!until || b.t.slice(0, 10) <= until));

// ------------------------------------------------------------- signal outcomes

/** 1-day and 3-day returns vs SPY for every signal, traded or not: the raw material for learning. */
export async function trackSignalOutcomes(day: DayInfo): Promise<number> {
  const rows = await sql`SELECT id, ticker, price_at_signal, spy_at_signal, created_at FROM signals
                         WHERE direction = 'positive' AND price_at_signal IS NOT NULL AND spy_at_signal IS NOT NULL
                         AND (outcome_extra_ret_1d IS NULL OR outcome_extra_ret_3d IS NULL)
                         AND created_at > now() - interval '10 days'`;
  if (!rows.length) return 0;
  const start = day.all[0]?.date ?? day.today;
  const bars = await dailyBars(rows.map((r) => r.ticker), start);
  let n = 0;
  for (const r of rows) {
    // The session the signal could first be acted on: same day if before the close, else the next.
    const first = day.all.find((s) => s.close > new Date(r.created_at))?.date;
    if (!first) continue;
    const d1 = sessionsAfter(first, 0, day.all);
    const d3 = sessionsAfter(first, 2, day.all);
    const calc = (d: string | null) => {
      if (!d || d > day.today) return null;
      const b = barOn(bars[r.ticker], d);
      const s = barOn(bars.SPY, d);
      if (!b || !s) return null;
      const ret = (b.c / Number(r.price_at_signal) - 1) * 100;
      const spyRet = (s.c / Number(r.spy_at_signal) - 1) * 100;
      return r4(ret - spyRet);
    };
    const o1 = calc(d1);
    const o3 = calc(d3);
    if (o1 === null && o3 === null) continue;
    await sql`UPDATE signals SET outcome_extra_ret_1d = COALESCE(outcome_extra_ret_1d, ${o1}),
              outcome_extra_ret_3d = COALESCE(outcome_extra_ret_3d, ${o3}) WHERE id = ${r.id}`;
    n++;
  }
  return n;
}

// ------------------------------------------------------------- grading

async function gradeClosedTrades(day: DayInfo, roomStart: number) {
  const rows = await sql`SELECT t.*, t.entry_trading_day::text AS entry_day, s.source_kind, s.event_type, s.move_pct
                         FROM trades t JOIN signals s ON s.id = t.signal_id
                         WHERE t.status = 'closed' AND t.mistake_type IS NULL`;
  if (!rows.length) return [] as { id: number; ticker: string; mistake: MistakeType | null; ret: number; extra: number; source: SourceKind; event: EventType }[];
  const bars = await dailyBars(rows.map((r) => r.ticker), day.all[0]?.date ?? day.today);
  const stats = await sql`SELECT s.source_kind, s.event_type, t.return_pct, t.extra_ret_vs_spy FROM trades t JOIN signals s ON s.id = t.signal_id WHERE t.status = 'closed'`;
  const out = [];
  for (const t of rows) {
    const entryDay = String(t.entry_day);
    const lastDay = sessionsAfter(entryDay, 2, day.all);
    const exitDay = new Date(t.exit_at).toISOString().slice(0, 10);
    const eb = barOn(bars[t.ticker], entryDay);
    const sb = barOn(bars.SPY, entryDay);
    const firstDay =
      eb && sb && t.spy_entry ? (eb.c / Number(t.entry_price) - 1) * 100 - (sb.c / Number(t.spy_entry) - 1) * 100 : null;
    const later = [barOn(bars[t.ticker], exitDay), ...barsAfter(bars[t.ticker], exitDay, lastDay)].filter(Boolean) as Bar[];
    const recovered = t.exit_reason === "stop_loss" ? later.some((b) => b.c > Number(t.entry_price)) : null;
    const maxHigh = later.length ? Math.max(...later.map((b) => b.h)) : null;
    const furtherRise = t.exit_reason === "take_profit" && maxHigh ? (maxHigh / Number(t.exit_price) - 1) * 100 : null;
    const src = stats.filter((s) => s.source_kind === t.source_kind).map((s) => Number(s.return_pct));
    const evt = stats.filter((s) => s.event_type === t.event_type).map((s) => Number(s.extra_ret_vs_spy));
    const mistake = classifyTrade({
      returnPct: Number(t.return_pct),
      extraRetPct: Number(t.extra_ret_vs_spy),
      exitReason: t.exit_reason,
      firstDayExtraRetPct: firstDay,
      moveBeforeEntryPct: t.move_pct === null ? null : Number(t.move_pct),
      roomStartPct: roomStart,
      recoveredAboveEntryAfterStop: recovered,
      furtherRiseAfterTargetPct: furtherRise,
      sourceAvgReturnPct: src.length >= 2 ? avg(src) : null,
      eventAvgExtraRetPct: evt.length >= 2 ? avg(evt) : null,
    });
    await sql`UPDATE trades SET mistake_type = ${mistake ?? "none"} WHERE id = ${t.id}`;
    out.push({
      id: Number(t.id),
      ticker: t.ticker as string,
      mistake,
      ret: Number(t.return_pct),
      extra: Number(t.extra_ret_vs_spy),
      source: t.source_kind as SourceKind,
      event: t.event_type as EventType,
    });
  }
  return out;
}

// ------------------------------------------------------------- the review

export async function dailyReview(job: string) {
  const day = await dayInfo();
  if (!day.isTradingDay) return { skipped: "not a trading day" };
  const today = day.today;
  const summary: string[] = [];
  const tuningRows = await getTuningRows();
  const rules = await getRules();

  const outcomes = await trackSignalOutcomes(day);
  summary.push(`${outcomes} signal outcomes updated`);

  // 1. Grade closed trades.
  const graded = await gradeClosedTrades(day, tuningRows.room_start_pct.value);
  summary.push(`${graded.length} trades graded`);

  // 2. Source trust, one step per closed trade.
  for (const g of graded) {
    const cur = await sql`SELECT trust FROM source_trust WHERE source_kind = ${g.source}`;
    if (!cur[0]) continue;
    const before = Number(cur[0].trust);
    const after = updatedTrust(before, g.ret);
    await sql`UPDATE source_trust SET trust = ${after}, n_trades = n_trades + 1,
              wins = wins + ${g.ret > 0 ? 1 : 0}, losses = losses + ${g.ret <= 0 ? 1 : 0}, updated_at = now()
              WHERE source_kind = ${g.source}`;
    await sql`INSERT INTO source_trust_history (source_kind, trust, trade_id) VALUES (${g.source}, ${after}, ${g.id})`;
    if (after !== before)
      await logChange(today, `source_trust:${g.source}`, before, after, `Trade #${g.id} ${g.ticker} returned ${g.ret.toFixed(2)}%`, [g.id]);
  }

  // 3. Event-type impact, blended with live results (each live trade = 3 historical events).
  const byEvent = new Map<string, number[]>();
  for (const g of graded) byEvent.set(g.event, [...(byEvent.get(g.event) ?? []), g.id]);
  for (const [event, ids] of byEvent) {
    const live = await sql`SELECT t.extra_ret_vs_spy FROM trades t JOIN signals s ON s.id = t.signal_id
                           WHERE t.status = 'closed' AND s.event_type = ${event}`;
    const rets = live.map((l) => Number(l.extra_ret_vs_spy));
    const es = (await sql`SELECT base_impact, n_events FROM event_stats WHERE event_type = ${event}`)[0];
    if (!es) continue;
    const before = Number(es.base_impact);
    const after = blendImpact(before, Number(es.n_events), before, rets);
    await sql`UPDATE event_stats SET base_impact = ${after}, live_n = ${rets.length}, live_avg_extra_ret = ${avg(rets)}, updated_at = now()
              WHERE event_type = ${event}`;
    if (after !== before)
      await logChange(today, `impact:${event}`, before, after, `${rets.length} live trades averaged ${(avg(rets) ?? 0).toFixed(2)} pts vs SPY`, ids);
  }

  // 4. Score threshold.
  const changed = new Set<string>();
  const tryTune = async (key: TuningKey, adj: { newValue: number; reason: string } | null, ids: number[] = []) => {
    if (!adj || changed.has(key) || tuningRows[key].locked) return;
    await setTuning(key, adj.newValue);
    await logChange(today, key, tuningRows[key].value, adj.newValue, adj.reason, ids);
    changed.add(key);
    summary.push(`${key}: ${tuningRows[key].value} → ${adj.newValue}`);
  };
  const closed = await sql`SELECT id, extra_ret_vs_spy, exit_reason, mistake_type FROM trades WHERE status = 'closed'`;
  const tradeCount = (await sql`SELECT count(*)::int AS n FROM trades WHERE status IN ('open', 'closed')`)[0].n as number;
  const pilot = day.all.filter((s) => s.date >= (process.env.PILOT_START_DATE || "2026-12-14") && s.date <= (process.env.PILOT_END_DATE || "2026-12-18"));
  const elapsed = pilot.filter((s) => s.date <= today).length;
  const behindPace = pilot.length > 0 && tradeCount < rules.min_trades_target * (elapsed / pilot.length);
  const th = tuningRows.threshold.value;
  const near = await sql`SELECT outcome_extra_ret_1d FROM signals WHERE status = 'rejected' AND rejected_reason LIKE 'Score%'
                         AND score >= ${th - 0.04} AND score < ${th} AND outcome_extra_ret_1d IS NOT NULL`;
  await tryTune(
    "threshold",
    adjustThreshold(tuningRows.threshold, closed.map((c) => Number(c.extra_ret_vs_spy)), near.map((n) => Number(n.outcome_extra_ret_1d)), behindPace),
    closed.map((c) => Number(c.id)),
  );

  // 5. Stop-loss, take-profit, room-to-move start.
  const stops = closed.filter((c) => c.exit_reason === "stop_loss");
  await tryTune("stop_loss_pct", adjustStop(tuningRows.stop_loss_pct, stops.map((s) => s.mistake_type === "stopped_early")), stops.map((s) => Number(s.id)));
  const targets = closed.filter((c) => c.exit_reason === "take_profit");
  await tryTune("take_profit_pct", adjustTarget(tuningRows.take_profit_pct, targets.map((s) => s.mistake_type === "sold_early")), targets.map((s) => Number(s.id)));
  const pricedIn = graded.filter((g) => g.mistake === "priced_in");
  await tryTune("room_start_pct", adjustRoomStart(tuningRows.room_start_pct, pricedIn.length), pricedIn.map((g) => g.id));

  // 6. Undo changes that made things worse (compare trades entered before vs after the change).
  const recent = await sql`SELECT * FROM learning_changes WHERE reverted_at IS NULL AND parameter IN ('threshold', 'stop_loss_pct', 'take_profit_pct', 'room_start_pct')
                           AND review_date < ${today}`;
  for (const ch of recent) {
    const at = new Date(ch.created_at).toISOString();
    const before = await sql`SELECT extra_ret_vs_spy FROM trades WHERE status = 'closed' AND entry_at < ${at} ORDER BY entry_at DESC LIMIT 6`;
    const after = await sql`SELECT extra_ret_vs_spy FROM trades WHERE status = 'closed' AND entry_at >= ${at}`;
    if (shouldRevert(before.map((b) => Number(b.extra_ret_vs_spy)), after.map((a) => Number(a.extra_ret_vs_spy)))) {
      const key = ch.parameter as TuningKey;
      if (tuningRows[key].locked || changed.has(key)) continue;
      await setTuning(key, Number(ch.old_value));
      await sql`UPDATE learning_changes SET reverted_at = now() WHERE id = ${ch.id}`;
      await logChange(today, key, ch.new_value, ch.old_value, `Undone: trades after the change did worse vs SPY than trades before it`);
      changed.add(key);
      summary.push(`reverted ${key}`);
    }
  }

  // 7. Lessons (Gemini), only when there is something to learn from.
  await sql`UPDATE lessons SET status = 'expired' WHERE status = 'active' AND expires_on < ${today}`;
  const losers = graded.filter((g) => g.mistake && g.mistake !== "market_dragged");
  const missed = await sql`SELECT s.id, s.ticker, s.event_type, s.score, s.rejected_reason, s.outcome_extra_ret_1d, n.headline
                           FROM signals s JOIN news_items n ON n.id = s.news_id
                           WHERE s.status IN ('rejected', 'expired') AND s.direction = 'positive' AND s.outcome_extra_ret_1d > 3
                           AND s.created_at > now() - interval '30 hours' ORDER BY s.outcome_extra_ret_1d DESC LIMIT 5`;
  if (losers.length || missed.length) {
    const lines: string[] = [];
    for (const g of losers) {
      const s = (await sql`SELECT s.reason, s.factors_note, n.headline FROM trades t JOIN signals s ON s.id = t.signal_id
                           JOIN news_items n ON n.id = s.news_id WHERE t.id = ${g.id}`)[0];
      lines.push(`Trade #${g.id} ${g.ticker} (${g.event}, source ${g.source}): return ${g.ret.toFixed(2)}%, vs SPY ${g.extra.toFixed(2)} pts. Mistake type: ${MISTAKE_LABELS[g.mistake!]}. Headline: ${s?.headline}. Reason given: ${s?.reason}. Factors: ${s?.factors_note}`);
    }
    for (const m of missed) {
      lines.push(`Missed signal #${m.id} ${m.ticker} (${m.event_type}, score ${Number(m.score).toFixed(2)}): rose ${Number(m.outcome_extra_ret_1d).toFixed(2)} pts vs SPY next day. Rejected because: ${m.rejected_reason}. Headline: ${m.headline}`);
    }
    const active = await activeLessons();
    const { lessons } = await writeLessons({ job, reviewText: lines.join("\n"), activeLessons: active.map((l) => l.text) });
    const expires = sessionsAfter(today, 3, day.all) ?? today;
    const room = Math.max(0, 10 - active.length);
    for (const l of lessons.slice(0, Math.min(3, room))) {
      await sql`INSERT INTO lessons (text, evidence_trade_ids, created_on, expires_on) VALUES (${l.text}, ${l.evidence_trade_ids}, ${today}, ${expires})`;
    }
    summary.push(`${Math.min(lessons.length, room, 3)} lessons written`);
  }

  return { summary: summary.join("; ") };
}
