// Scheduled jobs. Each one is safe to run late or twice: it checks the clock and the database
// rather than trusting that the scheduler fired exactly on time.

import { alpaca } from "./alpaca";
import { sql } from "./db";
import { earningsCalendar } from "./finnhub";
import { checkInbox } from "./inbox";
import { ingestAll, refreshCikTickers } from "./ingest";
import { dailyReview, trackSignalOutcomes } from "./learning";
import { dayInfo, quotes } from "./market";
import { sendDailyReport } from "./report";
import { processNews } from "./signals";
import { ensureSeeded } from "./state";
import {
  accountState,
  enterShortlisted,
  forcedExits,
  newsAndRuleExits,
  syncTrades,
  trimOversized,
} from "./trading";

type JobResult = Record<string, unknown> | string;

async function recordEquity() {
  const [acct, q] = await Promise.all([accountState(), quotes(["SPY"])]);
  await sql`INSERT INTO equity_points (at, equity, spy) VALUES (date_trunc('minute', now()), ${acct.equity}, ${q.SPY?.price ?? null})
            ON CONFLICT (at) DO NOTHING`;
}

function shift(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const JOBS: Record<string, (job: string) => Promise<JobResult>> = {
  /** 17:30 IST. Reference data: CIK map, earnings calendar, expired lessons. */
  daily_prep: async () => {
    await ensureSeeded();
    const cik = await refreshCikTickers().catch((e) => `cik error: ${e.message}`);
    const day = await dayInfo();
    const rows = await earningsCalendar(shift(day.today, -3), shift(day.today, 1)).catch(() => []);
    for (const r of rows) {
      if (!/^[A-Z]{1,5}$/.test(r.symbol)) continue;
      await sql`INSERT INTO earnings (ticker, report_date, hour, eps_estimate, eps_actual, revenue_estimate, revenue_actual)
                VALUES (${r.symbol}, ${r.date}, ${r.hour}, ${r.epsEstimate}, ${r.epsActual}, ${r.revenueEstimate}, ${r.revenueActual})
                ON CONFLICT (ticker, report_date) DO UPDATE SET eps_estimate = EXCLUDED.eps_estimate, eps_actual = COALESCE(EXCLUDED.eps_actual, earnings.eps_actual),
                  revenue_estimate = EXCLUDED.revenue_estimate, revenue_actual = COALESCE(EXCLUDED.revenue_actual, earnings.revenue_actual), updated_at = now()`;
    }
    await sql`UPDATE lessons SET status = 'expired' WHERE status = 'active' AND expires_on < ${day.today}`;
    return { cik_rows: cik, earnings_rows: rows.length, trading_day: day.isTradingDay };
  },

  /** 18:00 IST. Reads overnight news and filings and scores them before the open. */
  premarket_scan: async (job) => {
    await ensureSeeded();
    const ingest = await ingestAll(18);
    const scored = await processNews(job, { maxItems: 60, budgetMs: 170_000 });
    return { ingest, scored };
  },

  /** Hourly + inside every cycle. Applies verified rule changes from email. */
  inbox_check: async (job) => checkInbox(job),

  /** 19:00 IST, before the US open. Sent every trading day, also when nothing happened. */
  daily_report: async () => {
    const day = await dayInfo();
    const upcoming = day.isTradingDay ? day.today : day.nextSession?.date;
    if (!upcoming) return "no upcoming session";
    return sendDailyReport();
  },

  /** 20:15 IST (09:45 ET). First buys of the day. */
  open_entries: async (job) => {
    const started = Date.now();
    await syncTrades();
    const entries = await enterShortlisted(); // overnight shortlist first
    const ingest = await ingestAll(3);
    const scored = await processNews(job, { maxItems: 40, budgetMs: Math.max(30_000, 150_000 - (Date.now() - started)) });
    const entries2 = scored.shortlisted ? await enterShortlisted() : null;
    await recordEquity();
    return { entries, ingest, scored, entries2 };
  },

  /** Every 15 minutes in market hours. */
  intraday_cycle: async (job) => {
    const day = await dayInfo();
    if (!day.isOpen) return "market closed";
    const started = Date.now();
    const out: Record<string, unknown> = {};
    // Protective steps first, so slow AI calls can never delay a sell.
    out.sync = await syncTrades();
    out.inbox = await checkInbox(job).catch((e) => `inbox error: ${e.message}`);
    out.exits = await newsAndRuleExits();
    out.trims = await trimOversized();
    out.forced = await forcedExits(day); // only acts in the last 45 minutes
    out.entries = await enterShortlisted();
    out.ingest = await ingestAll(2);
    const scored = await processNews(job, { maxItems: 30, budgetMs: Math.max(20_000, 140_000 - (Date.now() - started)) });
    out.scored = scored;
    if (scored.shortlisted) out.entries2 = await enterShortlisted();
    await recordEquity();
    return out;
  },

  /** 01:45 IST (15:15 ET). Sells positions on their last allowed day. */
  forced_exits: async () => {
    await syncTrades();
    const sold = await forcedExits();
    await recordEquity();
    return { sold };
  },

  /** 03:00 IST, after the close. Final fills, daily snapshot, signal outcomes. */
  eod_reconcile: async () => {
    const day = await dayInfo();
    if (!day.isTradingDay) return "not a trading day";
    const sync = await syncTrades();
    const [acct, q] = await Promise.all([alpaca.account(), quotes(["SPY"])]);
    const cost = Number((await sql`SELECT COALESCE(sum(cost_usd), 0) AS c FROM ai_calls WHERE created_at > now() - interval '24 hours'`)[0].c);
    const opened = (await sql`SELECT count(*)::int AS n FROM trades WHERE entry_trading_day = ${day.today} AND status IN ('open', 'closed')`)[0].n;
    const closed = (await sql`SELECT count(*)::int AS n FROM trades WHERE status = 'closed' AND exit_at > ${day.session!.open.toISOString()}`)[0].n;
    await sql`INSERT INTO daily_snapshots (trading_day, equity, cash, spy_close, ai_cost_usd, trades_opened, trades_closed)
              VALUES (${day.today}, ${Number(acct.equity)}, ${Number(acct.cash)}, ${q.SPY?.price ?? null}, ${cost}, ${opened}, ${closed})
              ON CONFLICT (trading_day) DO UPDATE SET equity = EXCLUDED.equity, cash = EXCLUDED.cash, spy_close = EXCLUDED.spy_close,
                ai_cost_usd = EXCLUDED.ai_cost_usd, trades_opened = EXCLUDED.trades_opened, trades_closed = EXCLUDED.trades_closed`;
    await recordEquity();
    const outcomes = await trackSignalOutcomes(day);
    return { sync, outcomes };
  },

  /** 03:15 IST. The learning loop. */
  daily_review: async (job) => {
    await syncTrades();
    return dailyReview(job);
  },
};

export const JOB_NAMES = Object.keys(JOBS);

/**
 * Runs a job with a simple lock (one run of a job at a time; a lock older than 10 minutes is
 * treated as dead) and records the outcome in job_runs for the dashboard's health panel.
 */
export async function runJob(name: string): Promise<{ status: string; result?: JobResult; error?: string }> {
  const fn = JOBS[name];
  if (!fn) return { status: "error", error: `unknown job ${name}` };
  const running = await sql`SELECT id FROM job_runs WHERE job = ${name} AND status = 'running' AND started_at > now() - interval '10 minutes'`;
  if (running.length) return { status: "skipped", result: "another run is in progress" };
  await sql`UPDATE job_runs SET status = 'error', error = 'timed out', finished_at = now() WHERE job = ${name} AND status = 'running'`;
  const run = (await sql`INSERT INTO job_runs (job) VALUES (${name}) RETURNING id`)[0];
  try {
    const result = await fn(name);
    const text = typeof result === "string" ? result : JSON.stringify(result);
    await sql`UPDATE job_runs SET status = 'ok', finished_at = now(), summary = ${text.slice(0, 4000)} WHERE id = ${run.id}`;
    return { status: "ok", result };
  } catch (e) {
    const msg = (e as Error).stack ?? String(e);
    await sql`UPDATE job_runs SET status = 'error', finished_at = now(), error = ${msg.slice(0, 4000)} WHERE id = ${run.id}`;
    return { status: "error", error: (e as Error).message };
  }
}
