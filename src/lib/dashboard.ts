// Read-only queries for the dashboard. Every function tolerates a missing broker or empty tables
// so the pages always render. Wrapped in React cache() so the shell and the page share one query per request.

import { cache } from "react";
import { alpaca } from "./alpaca";
import { sql } from "./db";
import { env } from "./env";
import { dayInfo, spyBaseline } from "./market";
import { getRules, getTuningRows } from "./state";

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export const overview = cache(async function overview() {
  let equity: number | null = null;
  let cash: number | null = null;
  let lastEquity: number | null = null;
  let positions: Awaited<ReturnType<typeof alpaca.positions>> = [];
  let brokerError: string | null = null;
  try {
    const [a, p] = await Promise.all([alpaca.account(), alpaca.positions()]);
    equity = Number(a.equity);
    cash = Number(a.cash);
    lastEquity = Number(a.last_equity);
    positions = p;
  } catch (e) {
    brokerError = (e as Error).message.slice(0, 120);
  }
  const start = env.startingCapital();
  const [spyStart, spyNowRows] = await Promise.all([
    spyBaseline().catch(() => null),
    sql`SELECT spy FROM equity_points WHERE spy IS NOT NULL ORDER BY at DESC LIMIT 1`,
  ]);
  const spyNow = n(spyNowRows[0]?.spy);
  const t = (await sql`SELECT count(*) FILTER (WHERE status = 'closed')::int AS closed,
                         count(*) FILTER (WHERE status IN ('open', 'pending'))::int AS open,
                         count(*) FILTER (WHERE status = 'closed' AND pnl > 0)::int AS wins,
                         COALESCE(sum(pnl) FILTER (WHERE status = 'closed'), 0) AS realised
                       FROM trades`)[0];
  const cost = (await sql`SELECT COALESCE(sum(cost_usd), 0) AS total,
                            COALESCE(sum(cost_usd) FILTER (WHERE created_at > now() - interval '24 hours'), 0) AS day
                          FROM ai_calls`)[0];
  const rules = await getRules();
  return {
    equity,
    cash,
    start,
    dayChangePct: equity && lastEquity ? ((equity - lastEquity) / lastEquity) * 100 : null,
    returnPct: equity ? ((equity - start) / start) * 100 : null,
    spyReturnPct: spyStart && spyNow ? ((spyNow - spyStart) / spyStart) * 100 : null,
    positions,
    brokerError,
    closed: t.closed as number,
    open: t.open as number,
    wins: t.wins as number,
    realised: Number(t.realised),
    aiCostTotal: Number(cost.total),
    aiCostDay: Number(cost.day),
    rules,
    familyCount: env.familyCount(),
  };
});

/** Portfolio and SPY as % return from the pilot's start, for the comparison chart. */
export const returnSeries = cache(async function returnSeries() {
  const [rows, spyStart] = await Promise.all([
    sql`SELECT at, equity, spy FROM equity_points WHERE at >= ${env.pilotStart()}::date - interval '1 day' ORDER BY at`,
    spyBaseline().catch(() => null),
  ]);
  const start = env.startingCapital();
  return rows.map((r) => ({
    t: new Date(r.at).toISOString(),
    portfolio: ((Number(r.equity) - start) / start) * 100,
    spy: spyStart && r.spy ? ((Number(r.spy) - spyStart) / spyStart) * 100 : null,
  }));
});

export const tradeLog = cache(async function tradeLog() {
  const rows = await sql`SELECT t.id, t.ticker, t.qty, t.position_pct, t.entry_price, t.entry_at, t.entry_trading_day::text AS entry_day,
      t.stop_price, t.target_price, t.exit_price, t.exit_at, t.exit_reason, t.pnl, t.return_pct, t.extra_ret_vs_spy, t.mistake_type, t.status,
      s.event_type, s.source_kind, s.score, s.threshold, s.reason, s.factors_note, s.impact, s.surprise, s.surprise_method, s.confidence,
      s.source_trust, s.freshness, s.room_to_move, s.market_confirmation, s.market_regime, s.corroboration_bonus, s.cost_usd,
      n.url, n.headline, n.published_at, n.source, cp.name AS company
    FROM trades t JOIN signals s ON s.id = t.signal_id JOIN news_items n ON n.id = s.news_id
    LEFT JOIN company_profiles cp ON cp.ticker = t.ticker
    WHERE t.status <> 'cancelled' ORDER BY t.created_at DESC`;
  return rows;
});

export const rejectedSignals = cache(async function rejectedSignals(limit = 40) {
  return sql`SELECT s.id, s.ticker, s.event_type, s.direction, s.score, s.threshold, s.status, s.rejected_reason, s.reason,
               s.outcome_extra_ret_1d, s.outcome_extra_ret_3d, s.created_at, n.url, n.headline
             FROM signals s JOIN news_items n ON n.id = s.news_id
             WHERE s.status IN ('rejected', 'expired', 'shortlisted') ORDER BY s.created_at DESC LIMIT ${limit}`;
});

export const funnel = cache(async function funnel() {
  return (await sql`SELECT
      (SELECT count(*)::int FROM news_items WHERE created_at > now() - interval '24 hours') AS news,
      (SELECT count(*)::int FROM news_items WHERE created_at > now() - interval '24 hours' AND processed AND id IN (SELECT news_id FROM signals)) AS read_by_ai,
      (SELECT count(*)::int FROM signals WHERE created_at > now() - interval '24 hours') AS signals,
      (SELECT count(*)::int FROM signals WHERE created_at > now() - interval '24 hours' AND score >= threshold) AS above_threshold,
      (SELECT count(*)::int FROM trades WHERE created_at > now() - interval '24 hours' AND status <> 'cancelled') AS bought`)[0];
});

export const learningState = cache(async function learningState() {
  const [trust, events, changes, lessons, tuning, mistakes] = await Promise.all([
    sql`SELECT source_kind, trust, n_trades, wins, losses FROM source_trust ORDER BY trust DESC`,
    sql`SELECT * FROM event_stats ORDER BY base_impact DESC`,
    sql`SELECT * FROM learning_changes ORDER BY id DESC LIMIT 30`,
    sql`SELECT * FROM lessons ORDER BY id DESC LIMIT 15`,
    getTuningRows(),
    sql`SELECT mistake_type, count(*)::int AS n FROM trades WHERE mistake_type IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`,
  ]);
  return { trust, events, changes, lessons, tuning, mistakes };
});

export const rulesAndInbox = cache(async function rulesAndInbox() {
  const [versions, emails] = await Promise.all([
    sql`SELECT id, summary, source_email_id, effective_at, rules FROM rule_versions ORDER BY id DESC`,
    sql`SELECT id, from_addr, subject, received_at, auth_pass, classification, action_taken, reply_sent FROM emails ORDER BY received_at DESC LIMIT 30`,
  ]);
  return { versions, emails };
});

export const costs = cache(async function costs() {
  const [byDay, byPurpose] = await Promise.all([
    sql`SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date::text AS day, sum(cost_usd) AS cost, count(*)::int AS calls,
               sum(input_tokens)::bigint AS input_tokens, sum(output_tokens)::bigint AS output_tokens
        FROM ai_calls GROUP BY 1 ORDER BY 1 DESC LIMIT 14`,
    sql`SELECT purpose, sum(cost_usd) AS cost, count(*)::int AS calls FROM ai_calls GROUP BY 1 ORDER BY 2 DESC`,
  ]);
  return { byDay, byPurpose };
});

export const health = cache(async function health() {
  const [jobs, reports] = await Promise.all([
    sql`SELECT DISTINCT ON (job) job, status, started_at, finished_at, summary, error FROM job_runs ORDER BY job, started_at DESC`,
    sql`SELECT report_date::text AS report_date, subject, sent_at FROM reports ORDER BY report_date DESC LIMIT 10`,
  ]);
  const lastRun = jobs.reduce<Date | null>((m, j) => (!m || new Date(j.started_at) > m ? new Date(j.started_at) : m), null);
  const lastRunAgeHours = lastRun ? (Date.now() - lastRun.getTime()) / 3_600_000 : null;
  return { jobs, reports, lastRun, lastRunAgeHours };
});

/** Live status for the shell: is the US market open, and when did a job last run. */
export const liveStatus = cache(async function liveStatus() {
  const [day, h] = await Promise.all([
    dayInfo().catch(() => null),
    health().catch(() => null),
  ]);
  return { marketOpen: day?.isOpen ?? null, lastRun: h?.lastRun ?? null };
});
