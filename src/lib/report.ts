// Daily email report, sent before every US market open (also on quiet days).

import { alpaca } from "./alpaca";
import { EVENT_LABELS, SOURCE_LABELS, type EventType, type SourceKind } from "./config";
import { sql } from "./db";
import { sendEmail } from "./email";
import { env } from "./env";
import { dayInfo, holdingDay, macroStatus, quotes, spyBaseline } from "./market";
import { getRules, getTuning } from "./state";
import { fmtDay, fmtIST } from "./time";

const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v: number | null | undefined, dp = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(dp)}%`);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface ReportData {
  subject: string;
  text: string;
  html: string;
  reportDate: string;
}

export async function buildReport(now = new Date()): Promise<ReportData> {
  const day = await dayInfo(now);
  // The report goes out before the open, so "today" is the upcoming session and it reviews the last one.
  const target = day.isTradingDay && !(day.session && now >= day.session.close) ? day.today : day.nextSession?.date ?? day.today;
  const prev = [...day.all].reverse().find((s) => s.date < target)?.date ?? null;
  const prevSession = day.all.find((s) => s.date === prev) ?? null;
  const since = prevSession ? new Date(prevSession.open.getTime() - 9 * 3600_000) : new Date(now.getTime() - 24 * 3600_000);

  const [acct, positions, rules, tuning, q] = await Promise.all([
    alpaca.account(),
    alpaca.positions(),
    getRules(),
    getTuning(),
    quotes(["SPY"]),
  ]);
  const equity = Number(acct.equity);
  const cash = Number(acct.cash);
  const start = env.startingCapital();
  const spyStart = await spyBaseline().catch(() => null);
  const spyNow = q.SPY?.price ?? null;
  const spyRet = spyStart && spyNow ? ((spyNow - spyStart) / spyStart) * 100 : null;
  const portRet = ((equity - start) / start) * 100;

  const opened = await sql`SELECT t.*, s.reason, s.score, s.event_type, s.source_kind, n.url, n.headline FROM trades t
                           JOIN signals s ON s.id = t.signal_id JOIN news_items n ON n.id = s.news_id
                           WHERE t.created_at >= ${since.toISOString()} AND t.status <> 'cancelled' ORDER BY t.created_at`;
  const closed = await sql`SELECT t.*, n.url FROM trades t JOIN signals s ON s.id = t.signal_id JOIN news_items n ON n.id = s.news_id
                           WHERE t.status = 'closed' AND t.exit_at >= ${since.toISOString()} ORDER BY t.exit_at`;
  const openTrades = await sql`SELECT t.*, t.entry_trading_day::text AS entry_day, n.url FROM trades t JOIN signals s ON s.id = t.signal_id
                               JOIN news_items n ON n.id = s.news_id WHERE t.status = 'open' ORDER BY t.entry_at`;
  const totals = (await sql`SELECT count(*) FILTER (WHERE status = 'closed')::int AS closed, count(*) FILTER (WHERE status IN ('open','pending'))::int AS open,
                             count(*) FILTER (WHERE status = 'closed' AND pnl > 0)::int AS wins, COALESCE(sum(pnl) FILTER (WHERE status = 'closed'), 0) AS pnl
                             FROM trades`)[0];
  const rejectedCounts = await sql`SELECT COALESCE(split_part(rejected_reason, ' (', 1), 'other') AS why, count(*)::int AS n FROM signals
                                   WHERE created_at >= ${since.toISOString()} AND status IN ('rejected', 'expired') AND direction = 'positive'
                                   GROUP BY 1 ORDER BY 2 DESC LIMIT 5`;
  const signalCount = (await sql`SELECT count(*)::int AS n FROM signals WHERE created_at >= ${since.toISOString()}`)[0].n as number;
  const newsCount = (await sql`SELECT count(*)::int AS n FROM news_items WHERE created_at >= ${since.toISOString()}`)[0].n as number;
  const shortlisted = await sql`SELECT s.ticker, s.score, s.event_type, n.headline FROM signals s JOIN news_items n ON n.id = s.news_id
                                WHERE s.status = 'shortlisted' ORDER BY s.score DESC LIMIT 5`;
  const ruleChanges = await sql`SELECT summary, effective_at FROM rule_versions WHERE effective_at >= ${since.toISOString()} AND source_email_id IS NOT NULL`;
  const learned = await sql`SELECT parameter, old_value, new_value, reason FROM learning_changes WHERE created_at >= ${since.toISOString()} ORDER BY id`;
  const lessons = await sql`SELECT text FROM lessons WHERE status = 'active' ORDER BY id DESC LIMIT 5`;
  const emails = await sql`SELECT from_addr, subject, classification, action_taken FROM emails WHERE created_at >= ${since.toISOString()} ORDER BY created_at`;
  const costDay = Number((await sql`SELECT COALESCE(sum(cost_usd), 0) AS c FROM ai_calls WHERE created_at >= ${since.toISOString()}`)[0].c);
  const costAll = Number((await sql`SELECT COALESCE(sum(cost_usd), 0) AS c FROM ai_calls`)[0].c);
  const macro = await macroStatus(day.all.find((s) => s.date === target)?.open ?? now, rules);

  const L: string[] = [];
  const H: string[] = [];
  const section = (title: string) => {
    L.push("", title.toUpperCase(), "-".repeat(title.length));
    H.push(`<h3 style="margin:20px 0 6px;font-size:15px">${esc(title)}</h3>`);
  };
  const line = (t: string, html?: string) => {
    L.push(t);
    H.push(`<div style="margin:2px 0">${html ?? esc(t)}</div>`);
  };
  const link = (url: string, label = "news link") => `<a href="${esc(url)}">${esc(label)}</a>`;

  H.push(`<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:14px;color:#1a1a1a;max-width:720px">`);
  H.push(`<h2 style="margin:0 0 4px">Tripwire · daily report</h2><div style="color:#666">For ${fmtDay(target)} · generated ${esc(fmtIST(now))} · paper account</div>`);

  section("Portfolio");
  line(`Value ${money(equity)} (${pct(portRet)} since start of ${money(start)}). S&P 500 (SPY) over the same period: ${pct(spyRet)}.`);
  line(`Cash ${money(cash)} (${((cash / equity) * 100).toFixed(1)}% of the portfolio). Open positions: ${positions.length}.`);
  line(`Pilot so far: ${totals.closed} completed trades (${totals.wins} winners), ${totals.open} open, realised P&L ${money(Number(totals.pnl))}. Target: at least ${rules.min_trades_target} completed trades.`);

  section(`Trades bought ${prev ? fmtDay(prev) : "in the last session"}`);
  if (!opened.length) line("None.");
  for (const t of opened) {
    const ev = EVENT_LABELS[t.event_type as EventType] ?? t.event_type;
    const src = SOURCE_LABELS[t.source_kind as SourceKind] ?? t.source_kind;
    const txt = `${t.ticker}: ${t.qty} shares (${Number(t.position_pct).toFixed(1)}% of portfolio) at ${t.entry_price ? money(Number(t.entry_price)) : "pending"}. ${ev}, ${src}, score ${Number(t.score).toFixed(2)}. Why: ${t.reason}`;
    line(`${txt} News: ${t.url}`, `<b>${esc(t.ticker)}</b>: ${esc(txt.slice(t.ticker.length + 2))} ${link(t.url)}`);
  }

  section("Trades sold");
  if (!closed.length) line("None.");
  for (const t of closed) {
    const why = { stop_loss: "stop-loss hit", take_profit: "take-profit hit", time_limit: "3-day limit", bad_news: "negative news", pilot_end: "end of pilot", rule_change: "rule change from Karthik" }[t.exit_reason as string] ?? t.exit_reason;
    const txt = `${t.ticker}: sold ${t.qty} at ${money(Number(t.exit_price))}, ${pct(Number(t.return_pct))} (${money(Number(t.pnl))}), ${pct(Number(t.extra_ret_vs_spy))} vs SPY. Exit: ${why}.`;
    line(`${txt} News: ${t.url}`, `${esc(txt)} ${link(t.url)}`);
  }

  section("Open positions");
  if (!openTrades.length) line("None.");
  for (const t of openTrades) {
    const p = positions.find((x) => x.symbol === t.ticker);
    const n = holdingDay(String(t.entry_day), target, day.all);
    const lastDay = day.all.filter((s) => s.date >= String(t.entry_day))[rules.max_hold_days - 1]?.date;
    const txt = `${t.ticker}: ${t.qty} shares, ${p ? pct(Number(p.unrealized_plpc) * 100) : "—"} so far. Day ${n} of ${rules.max_hold_days} today; sold by ${lastDay ? fmtDay(lastDay) : "—"} at 01:45 IST at the latest. Stop ${money(Number(t.stop_price))}, target ${money(Number(t.target_price))}.`;
    line(txt);
  }

  if (!opened.length && !closed.length) {
    section("Why no trades");
    line(`${newsCount} news items and filings read, ${signalCount} signals scored.`);
    for (const r of rejectedCounts) line(`${r.n} × ${r.why}`);
    line("The system only buys when a specific news event clears the score threshold and every risk rule.");
  }

  section("Today's plan");
  line(`Score threshold ${tuning.threshold.toFixed(2)}, stop-loss −${tuning.stop_loss_pct}%, take-profit +${tuning.take_profit_pct}%, max ${rules.max_position_pct}% per stock.`);
  if (day.isLastPilotDay && target === day.today) line("Last day of the pilot: no new buys; every position is sold before the close.");
  if (macro.events.length) line(`Major announcements today: ${macro.events.map((e) => `${e.event} at ${fmtIST(e.at)}`).join(", ")}. Positions capped at ${rules.macro_day_max_pct}% and no buys around the release.`);
  if (shortlisted.length) {
    line("Candidates from overnight news (re-checked against live prices after the open):");
    for (const s of shortlisted) line(`• ${s.ticker} (${EVENT_LABELS[s.event_type as EventType] ?? s.event_type}, score ${Number(s.score).toFixed(2)}): ${s.headline}`);
  } else line("No candidates yet; the system scans news every 15 minutes during market hours.");

  section("Rules and instructions");
  if (!ruleChanges.length) line("No rule changes received.");
  for (const r of ruleChanges) line(`Changed ${fmtIST(r.effective_at)}: ${r.summary}`);
  if (rules.custom_instructions.length) line(`Standing instructions: ${rules.custom_instructions.join(" | ")}`);
  if (rules.excluded_tickers.length) line(`Excluded stocks: ${rules.excluded_tickers.join(", ")}`);
  for (const e of emails) line(`Email from ${e.from_addr} ("${e.subject}"): ${e.classification}, ${e.action_taken}`);

  section("What the system learned");
  if (!learned.length) line("No changes (not enough closed trades yet, or nothing went wrong).");
  for (const l of learned) line(`${l.parameter}: ${l.old_value} → ${l.new_value}. ${l.reason}`);
  if (lessons.length) line(`Active lessons for the news analyst: ${lessons.map((l) => l.text).join(" | ")}`);

  section("Running cost");
  line(`AI usage in the last day: ${money(costDay)}. Total so far: ${money(costAll)}. Hosting, database and data feeds run on free tiers ($0).`);

  if (env.appUrl()) {
    L.push("", `Dashboard: ${env.appUrl()}`);
    H.push(`<p style="margin-top:20px"><a href="${esc(env.appUrl())}">Open the dashboard</a></p>`);
  }
  H.push(`<p style="color:#888;font-size:12px;margin-top:24px">Paper trading only: no real money is involved.</p></div>`);

  return {
    subject: `Tripwire daily report · ${fmtDay(target)}`,
    text: L.join("\n").trim(),
    html: H.join("\n"),
    reportDate: target,
  };
}

/** Builds and sends the report once per date. */
export async function sendDailyReport(force = false) {
  const r = await buildReport();
  const existing = await sql`SELECT sent_at FROM reports WHERE report_date = ${r.reportDate}`;
  if (existing[0]?.sent_at && !force) return { sent: false, reason: "already sent", reportDate: r.reportDate };
  await sendEmail({ to: env.reportTo(), subject: r.subject, text: r.text, html: r.html });
  await sql`INSERT INTO reports (report_date, subject, body_text, body_html, sent_at) VALUES (${r.reportDate}, ${r.subject}, ${r.text}, ${r.html}, now())
            ON CONFLICT (report_date) DO UPDATE SET subject = EXCLUDED.subject, body_text = EXCLUDED.body_text, body_html = EXCLUDED.body_html, sent_at = now()`;
  return { sent: true, reportDate: r.reportDate };
}
