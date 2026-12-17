// Daily email report, sent before every US market open (also on quiet days).

import { alpaca } from "./alpaca";
import { EVENT_LABELS, SOURCE_LABELS, type EventType, type SourceKind } from "./config";
import { sql } from "./db";
import { sendEmail } from "./email";
import { env } from "./env";
import { dayInfo, holdingDay, macroStatus, quotes, spyBaseline } from "./market";
import { getRules, getTuning } from "./state";
import { fmtDay, fmtIST } from "./time";
import { renderHtml, renderText, type ReportView } from "./report-email";
import { LAST_DAY_BUY_CUTOFF_MIN } from "./risk";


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

  const opened = await sql`SELECT t.*, s.reason, s.score, s.event_type, s.source_kind, n.url, n.headline, cp.name AS company FROM trades t
                           JOIN signals s ON s.id = t.signal_id JOIN news_items n ON n.id = s.news_id
                           LEFT JOIN company_profiles cp ON cp.ticker = t.ticker
                           WHERE t.created_at >= ${since.toISOString()} AND t.status <> 'cancelled' ORDER BY t.created_at`;
  const closed = await sql`SELECT t.*, n.url, cp.name AS company FROM trades t JOIN signals s ON s.id = t.signal_id JOIN news_items n ON n.id = s.news_id
                           LEFT JOIN company_profiles cp ON cp.ticker = t.ticker
                           WHERE t.status = 'closed' AND t.exit_at >= ${since.toISOString()} ORDER BY t.exit_at`;
  const openTrades = await sql`SELECT t.*, t.entry_trading_day::text AS entry_day, n.url FROM trades t JOIN signals s ON s.id = t.signal_id
                               JOIN news_items n ON n.id = s.news_id WHERE t.status = 'open' ORDER BY t.entry_at`;
  const totals = (await sql`SELECT count(*) FILTER (WHERE status = 'closed')::int AS closed, count(*) FILTER (WHERE status IN ('open','pending'))::int AS open,
                             count(*) FILTER (WHERE status = 'closed' AND pnl > 0)::int AS wins, COALESCE(sum(pnl) FILTER (WHERE status = 'closed'), 0) AS pnl
                             FROM trades`)[0];
  // "Score 0.04 below threshold 0.35" and "Score 0.06 below threshold 0.35" count as one reason.
  const rejectedCounts = await sql`SELECT COALESCE(regexp_replace(split_part(rejected_reason, ' (', 1), '^Score [0-9.]+ below threshold ([0-9.]+)$', 'Score below threshold \\1'), 'other') AS why,
                                   count(*)::int AS n FROM signals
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

  // ---- view for the email renderer (report-email.ts) ----
  const hm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  const pilotSessions = day.all.filter((s) => s.date >= env.pilotStart() && s.date <= env.pilotEnd());
  const lastPilot = pilotSessions[pilotSessions.length - 1] ?? null;
  const kind: ReportView["kind"] = !prev || prev < env.pilotStart() ? "first" : lastPilot && target === lastPilot.date ? "last" : "normal";
  // Sell-by: 45 minutes before the close of the last holding session (or of the pilot's last session).
  const sellBy = (entryDay: string) => {
    const holdLast = day.all.filter((s) => s.date >= entryDay)[rules.max_hold_days - 1] ?? null;
    const endOfPilot = !!lastPilot && (!holdLast || lastPilot.date < holdLast.date);
    const s = endOfPilot ? lastPilot : holdLast;
    return { text: s ? fmtIST(new Date(s.close.getTime() - 45 * 60_000)).replace(", ", " at ") : "—", endOfPilot };
  };
  const exitLabel: Record<string, string> = {
    stop_loss: "Stop-loss hit",
    take_profit: "Take-profit hit",
    time_limit: "3-day limit",
    bad_news: "Negative news",
    pilot_end: "End of pilot",
    rule_change: "Rule change from Karthik",
  };
  const sectors = rules.excluded_sectors;
  const excluded =
    !sectors.length && !rules.excluded_tickers.length
      ? "None."
      : `${sectors.length ? `${sectors.join(" and ")} sector${sectors.length > 1 ? "s" : ""}.` : ""}${sectors.length ? " " : ""}${rules.excluded_tickers.length ? `Stocks: ${rules.excluded_tickers.join(", ")}.` : "No individual stocks."}`;
  const notes: ReportView["notes"] = [];
  const tradesSoFar = Number(totals.closed) + Number(totals.open);
  const catchUp = kind === "last" && tradesSoFar < rules.min_trades_target;
  if (kind === "last") {
    const soldBy = lastPilot ? `, by ${fmtIST(new Date(lastPilot.close.getTime() - 45 * 60_000)).replace(", ", " at ")}` : "";
    const buyUntil = lastPilot ? fmtIST(new Date(lastPilot.close.getTime() - LAST_DAY_BUY_CUTOFF_MIN * 60_000)).replace(/^.*, /, "") : null;
    notes.push(
      catchUp
        ? {
            kind: "warn",
            title: `Last day of the pilot: catch-up buys only, up to ${rules.min_trades_target} trades`,
            body: `It has ${tradesSoFar} of ${rules.min_trades_target} trades, so it may still buy on news that clears every rule${buyUntil ? ` until ${buyUntil}` : ""}. Every open position is sold before the close${soldBy}.`,
          }
        : {
            kind: "warn",
            title: "Last day of the pilot: no new buys",
            body: `The ${openTrades.length} open position${openTrades.length === 1 ? " is" : "s are"} sold before the close${soldBy}.`,
          },
    );
  }
  for (const e of macro.events)
    notes.push({ kind: "warn", title: e.event, body: `${fmtIST(e.at)}. New positions are capped at ${rules.macro_day_max_pct}% and there are no buys around the release.` });
  if (kind === "first") notes.push({ kind: "info", title: "First day of the pilot", body: "News scanning starts at 18:00 IST and the US market opens at 20:00 IST." });

  const view: ReportView = {
    kind,
    date: fmtDay(target),
    subject: `Tripwire daily report · ${fmtDay(target)}`,
    generated: `${hm(now)} IST`,
    session: prevSession ? `${fmtDay(prevSession.date)} session (${hm(prevSession.open)}–${hm(prevSession.close)} IST)` : null,
    dashboardUrl: env.appUrl() || "https://tripwire-blue.vercel.app",
    portfolio: {
      value: equity,
      ret: portRet,
      start,
      spy: spyRet,
      cash,
      cashPct: equity > 0 ? (cash / equity) * 100 : 0,
      open: Number(totals.open),
      completed: Number(totals.closed),
      winners: Number(totals.wins),
      realised: Number(totals.pnl),
      target: rules.min_trades_target,
    },
    bought: opened.map((t) => ({
      ticker: String(t.ticker),
      company: t.company ? String(t.company) : null,
      qty: Number(t.qty),
      pct: Number(t.position_pct),
      price: t.entry_price ? Number(t.entry_price) : null,
      event: EVENT_LABELS[t.event_type as EventType] ?? String(t.event_type),
      source: SOURCE_LABELS[t.source_kind as SourceKind] ?? String(t.source_kind),
      score: Number(t.score),
      reason: String(t.reason ?? ""),
      url: String(t.url),
    })),
    sold: closed.map((t) => ({
      ticker: String(t.ticker),
      company: t.company ? String(t.company) : null,
      qty: Number(t.qty),
      price: Number(t.exit_price),
      ret: Number(t.return_pct),
      pnl: Number(t.pnl),
      vs: t.extra_ret_vs_spy === null ? null : Number(t.extra_ret_vs_spy),
      exit: exitLabel[t.exit_reason as string] ?? String(t.exit_reason),
      url: String(t.url),
    })),
    open: openTrades.map((t) => {
      const pos = positions.find((x) => x.symbol === t.ticker);
      const sb = sellBy(String(t.entry_day));
      return {
        ticker: String(t.ticker),
        qty: Number(t.qty),
        ret: pos ? Number(pos.unrealized_plpc) * 100 : null,
        day: holdingDay(String(t.entry_day), target, day.all),
        sellBy: sb.text,
        endOfPilot: sb.endOfPilot,
        stop: Number(t.stop_price),
        target: Number(t.target_price),
      };
    }),
    why:
      opened.length || closed.length
        ? null
        : kind === "first"
          ? { first: true }
          : { read: newsCount, scored: signalCount, reasons: rejectedCounts.map((r) => [String(r.why), Number(r.n)] as [string, number]) },
    notes,
    candidates:
      kind === "last" && !catchUp
        ? null
        : shortlisted.map((s) => ({
            ticker: String(s.ticker),
            event: EVENT_LABELS[s.event_type as EventType] ?? String(s.event_type),
            score: Number(s.score),
            headline: String(s.headline ?? ""),
          })),
    plan: {
      threshold: tuning.threshold,
      stopPct: tuning.stop_loss_pct,
      takeProfitPct: tuning.take_profit_pct,
      maxPct: rules.max_position_pct,
      maxHoldDays: rules.max_hold_days,
    },
    ruleChanges: ruleChanges.map((r) => [fmtIST(r.effective_at).replace(/ IST$/, ""), String(r.summary)] as [string, string]),
    standing: rules.custom_instructions,
    excluded,
    emails: emails.map((e) => ({
      from: String(e.from_addr),
      subject: String(e.subject ?? ""),
      cls: String(e.classification),
      trusted: e.classification !== "untrusted",
      action: String(e.action_taken ?? ""),
    })),
    learned: learned.map((l) => ({ parameter: String(l.parameter), old: String(l.old_value), next: String(l.new_value), reason: String(l.reason) })),
    lessons: lessons.map((l) => String(l.text)),
    cost: { day: costDay, total: costAll },
  };

  return {
    subject: view.subject,
    text: renderText(view),
    html: renderHtml(view),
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
