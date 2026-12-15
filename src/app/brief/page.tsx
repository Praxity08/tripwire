import Link from "next/link";
import { Fragment, type CSSProperties } from "react";
import { ExplainerLayout } from "@/components/Explainer";
import {
  Card,
  Key,
  money,
  StatusIcon,
  Table,
  type StatusKind,
} from "@/components/ui";
import { Donut, TradeProgress20 } from "@/components/viz";
import {
  health,
  learningState,
  overview,
  rulesAndInbox,
  tradeLog,
} from "@/lib/dashboard";
import { fmtIST } from "@/lib/time";
import { pilotWeek } from "@/lib/week";

export const dynamic = "force-dynamic";
export const metadata = { title: "Brief checklist" };

type Row = {
  req: string;
  how: string;
  check: { href: string; label: string }[];
  status: StatusKind;
  now?: string;
};
type Group = { title: string; lead: string; rows: Row[] };

const SECTIONS = [
  { id: "summary", title: "Summary" },
  { id: "checklist", title: "Checklist" },
];

const STATUS_LABEL: Record<StatusKind, string> = {
  ok: "Met",
  unk: "In progress",
  fail: "Not met yet",
};

/** Live facts behind the checklist. Every loader is optional: a failure leaves that row "in progress", never a false tick. */
async function facts() {
  const [ov, trades, h, ls, ri, week] = await Promise.all([
    overview().catch(() => null),
    tradeLog().catch(() => null),
    health().catch(() => null),
    learningState().catch(() => null),
    rulesAndInbox().catch(() => null),
    pilotWeek().catch(() => null),
  ]);
  const rules = ov?.rules;
  const cap = rules?.max_position_pct ?? 10;
  const maxHold = rules?.max_hold_days ?? 3;
  const target = rules?.min_trades_target ?? 20;
  const brokerOk =
    !!ov && !ov.brokerError && ov.equity !== null && ov.equity > 0;
  const posPcts = brokerOk
    ? ov!.positions
        .map((p) => (Math.abs(Number(p.market_value)) / ov!.equity!) * 100)
        .filter(Number.isFinite)
    : [];
  const maxPos = posPcts.length ? Math.max(...posPcts) : 0;
  const cashPct =
    brokerOk && ov!.cash !== null ? (ov!.cash / ov!.equity!) * 100 : null;
  const all = trades ?? [];
  const closed = ov?.closed ?? all.filter((t) => t.status === "closed").length;
  const open =
    ov?.open ??
    all.filter((t) => t.status === "open" || t.status === "pending").length;
  const wins =
    ov?.wins ??
    all.filter((t) => t.status === "closed" && Number(t.pnl) > 0).length;
  const withLink = all.filter((t) => t.url && t.reason).length;
  const overdue =
    week && all.length
      ? all.filter(
          (t) =>
            t.status === "open" &&
            t.entry_day &&
            week.holding(t.entry_day, maxHold).day > maxHold,
        ).length
      : 0;
  const now = Date.now();
  // A report is due at 19:00 IST (13:30 UTC) on each pilot trading day.
  const due = (week?.sessions ?? [])
    .filter((s) => now >= new Date(`${s.date}T13:30:00Z`).getTime())
    .map((s) => s.date);
  const sent = new Set(
    (h?.reports ?? [])
      .filter((r) => r.sent_at)
      .map((r) => String(r.report_date).slice(0, 10)),
  );
  const sentDue = due.filter((d) => sent.has(d)).length;
  const emailRuleVersions = (ri?.versions ?? []).filter(
    (v) => v.source_email_id,
  );
  const lastRunAge = h?.lastRunAgeHours ?? null;
  return {
    brokerOk,
    equity: ov?.equity ?? null,
    cap,
    maxHold,
    target,
    maxPos,
    nPos: posPcts.length,
    cashPct,
    cashBuffer: rules?.cash_buffer_pct ?? 5,
    closed,
    open,
    wins,
    losses: Math.max(0, closed - wins),
    nTrades: all.length,
    withLink,
    overdue,
    due: due.length,
    sentDue,
    sentTotal: sent.size,
    jobsRun: h?.jobs.length ?? 0,
    lastRun: h?.lastRun ?? null,
    lastRunAge,
    changes: ls?.changes.length ?? 0,
    trustRows: ls?.trust.length ?? 0,
    ruleVersion: (ri?.versions ?? []).length || 1,
    emailRuleVersions: emailRuleVersions.length,
    emails: ri?.emails.length ?? 0,
    aiCost: ov?.aiCostTotal ?? null,
    weekStarted: due.length > 0,
  };
}

function groups(f: Awaited<ReturnType<typeof facts>>): Group[] {
  const k = "/karthik";
  return [
    {
      title: "The pilot",
      lead: "What the committee asked the system to do during 14–18 December 2026.",
      rows: [
        {
          req: "Run entirely on its own every US trading day; nobody presses a button",
          how: "A cloud scheduler calls nine jobs on time every day (prep, scan, report, entries, a 15-minute cycle, inbox, exits, reconcile, review). Each is safe to run late or twice, and key jobs have backups.",
          check: [
            { href: "/anand", label: "Status checks" },
            { href: `${k}#health`, label: "Job health" },
          ],
          status:
            f.lastRunAge === null
              ? f.weekStarted
                ? "fail"
                : "unk"
              : f.lastRunAge <= 26
                ? "ok"
                : "fail",
          now: f.lastRun
            ? `Last job ran ${fmtIST(f.lastRun)}`
            : "No scheduled job has run yet",
        },
        {
          req: "Paper account only; no live account, no real money",
          how: "The broker address is fixed to Alpaca’s paper endpoint in code, and the key pair is a paper key (starts with PK). There is no live account.",
          check: [{ href: "/safety", label: "Rules & safety" }],
          status: "ok",
          now:
            f.brokerOk && f.equity !== null
              ? `Paper account reachable · ${money(f.equity)}`
              : "Paper endpoint fixed in code; broker not reachable right now",
        },
        {
          req: "Grow the $100,000 as much as possible",
          how: "Buys only high-scoring company events, sizes bigger for stronger signals (5–9%), and cuts losers early with a stop-loss while letting winners reach a take-profit.",
          check: [{ href: "/anand", label: "Return vs the market" }],
          status: "unk",
          now: "Judged at the end of the week",
        },
        {
          req: "Every position opened because of a specific news event",
          how: "The risk guard refuses any order without a stored news item or filing and a working link. Economy-wide news is never a reason to buy.",
          check: [
            { href: `${k}#trades`, label: "Trade log" },
            { href: "/scoring", label: "Scoring rubric" },
          ],
          status:
            f.nTrades === 0 ? "unk" : f.withLink === f.nTrades ? "ok" : "fail",
          now: f.nTrades
            ? `${f.withLink} of ${f.nTrades} trades have a news link`
            : "No trades yet",
        },
        {
          req: "Sold within three trading days",
          how: "The purchase day counts as day 1. A dedicated job sells at the limit, the 15-minute cycle is a backup, and everything is sold on the last pilot day.",
          check: [
            { href: "/safety#rules", label: "Rule 3" },
            { href: `${k}#positions`, label: "Day timers" },
          ],
          status: f.nTrades === 0 ? "unk" : f.overdue ? "fail" : "ok",
          now: f.nTrades
            ? f.overdue
              ? `${f.overdue} position${f.overdue === 1 ? "" : "s"} past day ${f.maxHold}`
              : `None held past day ${f.maxHold}`
            : "No trades yet",
        },
        {
          req: `No single stock above ${f.cap}% of the portfolio`,
          how: "Buys are capped at 9% to leave room for gains, and any position drifting above the cap is trimmed back. Karthik can lower the cap by email.",
          check: [
            { href: "/safety#rules", label: "Rule 1" },
            { href: `${k}#positions`, label: "Open positions" },
          ],
          status: !f.brokerOk ? "unk" : f.maxPos <= f.cap ? "ok" : "fail",
          now: !f.brokerOk
            ? "Broker not reachable right now"
            : f.nPos
              ? `Largest is ${f.maxPos.toFixed(1)}%`
              : "No open positions",
        },
        {
          req: "Never run out of cash",
          how: `Spends only settled cash minus a ${f.cashBuffer}% buffer. Margin, short selling and options are never used.`,
          check: [{ href: "/safety#rules", label: "Rule 2" }],
          status: f.cashPct === null ? "unk" : f.cashPct >= 0 ? "ok" : "fail",
          now:
            f.cashPct === null
              ? "Broker not reachable right now"
              : `${f.cashPct.toFixed(0)}% in cash today`,
        },
        {
          req: `At least ${f.target} completed trades, but no trade without a good reason`,
          how: "Up to 8 new positions a day and 12 open at once, each held 1–3 days, so cash turns over. The score line and risk guard still apply, so a quiet day is allowed. If near-misses keep proving right and trading is behind pace, learning may lower the line a little.",
          check: [
            { href: "/anand", label: "Trades completed" },
            { href: "/learning#tuning", label: "Threshold rule" },
          ],
          status: f.closed >= f.target ? "ok" : "unk",
          now: `${f.closed} of ${f.target} so far${f.open ? `, ${f.open} open` : ""}`,
        },
        {
          req: "A written reason for every trade that someone can check, including the news it came from",
          how: "Each trade stores the reason in plain words, the original link (SEC filing or news article), the source and all eight score factors.",
          check: [{ href: `${k}#trades`, label: "Trade log" }],
          status:
            f.nTrades === 0 ? "unk" : f.withLink === f.nTrades ? "ok" : "fail",
          now: f.nTrades
            ? `${f.withLink} of ${f.nTrades} trades`
            : "No trades yet",
        },
        {
          req: "Choose which news and filings to follow, and how far to trust each",
          how: "Five sources: Alpaca/Benzinga news, SEC 8-K filings, SEC Form 4 insider buys, Finnhub earnings estimates and live market data. Each kind of source has a trust value.",
          check: [{ href: "/scoring", label: "Source trust" }],
          status: "ok",
          now: "Five sources, each with a trust value",
        },
        {
          req: "Learn from closed trades, so a source that keeps leading it wrong counts for less",
          how: "Source trust moves after every closed trade. Each night the learning loop also adjusts event impacts, the threshold and exit levels, writes lessons, and undoes changes that hurt.",
          check: [{ href: "/learning", label: "Learning loop" }],
          status: f.changes > 0 ? "ok" : "unk",
          now: f.changes
            ? `${f.changes} change${f.changes === 1 ? "" : "s"} logged`
            : "First review after the first trade closes",
        },
        {
          req: "Follow Karthik’s emailed change to the conditions from then on; handle other emails",
          how: "Verified emails from Anchorline addresses become a new rule version that applies immediately, with a reply confirming it. Unclear requests get a question back. Other or forged emails are logged and never acted on.",
          check: [
            { href: "/safety#email", label: "Changing the rules" },
            { href: `${k}#inbox`, label: "Inbox log" },
          ],
          status: f.emailRuleVersions > 0 ? "ok" : "unk",
          now: f.emailRuleVersions
            ? `Rules v${f.ruleVersion} in force, from Karthik’s email`
            : `Ready; no rule-change email yet (v${f.ruleVersion} in force)`,
        },
      ],
    },
    {
      title: "What Anchorline expects to see",
      lead: "The daily email and the three dashboard views.",
      rows: [
        {
          req: "A short email each evening before the US open: what was bought or sold, why, and what happened to earlier trades. On a quiet day, that nothing was done and why",
          how: "Sent to squad_1@pg27.mesaschool.co at 19:00 IST with a 19:30 backup, every pilot day, quiet days included. Every report is archived on this site.",
          check: [{ href: "/reports", label: "Daily reports" }],
          status: f.due === 0 ? "unk" : f.sentDue >= f.due ? "ok" : "fail",
          now: f.due
            ? `${f.sentDue} of ${f.due} due so far sent`
            : "First report due 19:00 IST on day 1",
        },
        {
          req: "Karthik’s view: every trade, its reason, and the cost of running the system each day",
          how: "Trade log with reasons, links and score breakdowns; rejected ideas; source trust; learning; rules and inbox; AI and data cost per day and per trade; job health.",
          check: [{ href: k, label: "Investment head" }],
          status: "ok",
          now:
            f.aiCost !== null
              ? `Running cost so far ${money(f.aiCost)}`
              : undefined,
        },
        {
          req: "A view of one family’s share of the portfolio",
          how: "Assumes the 14 families hold equal shares (1/14 each). Shows the family’s value, holdings and recent trades in plain words, with news links.",
          check: [{ href: "/family", label: "Family view" }],
          status: "ok",
        },
        {
          req: "Mr Anand’s summary of how the portfolio is doing overall",
          how: "Return next to the market’s, scorecard, best and worst trade, a chart, total cost, what it learned, and status checks.",
          check: [{ href: "/anand", label: "Chairman summary" }],
          status: "ok",
        },
      ],
    },
    {
      title: "How it will be assessed",
      lead: "The graders judge what the system actually does. Here is where each piece of evidence lives.",
      rows: [
        {
          req: "Read the records in the paper account",
          how: "Every order carries a client ID of the form al-<signal number>, so each Alpaca order can be matched to the signal, news and reason that caused it.",
          check: [{ href: `${k}#trades`, label: "Trade log" }],
          status: f.nTrades ? "ok" : "unk",
          now: f.nTrades ? undefined : "No orders yet",
        },
        {
          req: "Follow the news links behind the trades",
          how: "Links go to the original SEC filing or news article, never to a copy, and the risk guard refuses orders without one.",
          check: [{ href: `${k}#trades`, label: "Trade log" }],
          status:
            f.nTrades === 0 ? "unk" : f.withLink === f.nTrades ? "ok" : "fail",
          now: f.nTrades ? undefined : "No trades yet",
        },
        {
          req: "Read the emails the system sends; send emails as Karthik",
          how: "Daily reports and replies come from the system’s own Gmail address. Every email received is logged with its sender check, what it was classed as, and what was done.",
          check: [
            { href: "/reports", label: "Reports" },
            { href: `${k}#inbox`, label: "Inbox log" },
          ],
          status: f.sentTotal > 0 ? "ok" : "unk",
          now: `${f.sentTotal} report${f.sentTotal === 1 ? "" : "s"} sent · ${f.emails} email${f.emails === 1 ? "" : "s"} received`,
        },
        {
          req: "A link that does not open scores zero",
          how: "Every page here is public and read-only, with no login. Every news link is stored at the moment of the trade.",
          check: [{ href: "/", label: "Overview" }],
          status: "ok",
        },
      ],
    },
  ];
}

export default async function BriefPage() {
  const f = await facts();
  const gs = groups(f);
  const rows = gs.flatMap((g) => g.rows);
  const met = rows.filter((r) => r.status === "ok").length;
  const prog = rows.filter((r) => r.status === "unk").length;
  const fail = rows.filter((r) => r.status === "fail").length;
  const failed = rows.filter((r) => r.status === "fail");

  return (
    <ExplainerLayout
      href="/brief"
      kicker="How Tripwire works · Brief"
      title="Every requirement, and where to check it"
      sub="The Anchorline Capital pilot brief as a checklist, line by line. Each line says how Tripwire meets it, shows its live status, and links to the place on the dashboard that proves it."
      sections={SECTIONS}
    >
      <Card
        id="summary"
        title="Where the brief stands"
        subtitle={`Live, as of ${fmtIST(new Date())}`}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 24,
            flexWrap: "wrap",
          }}
        >
          <Donut
            parts={[
              { color: "--good", value: met },
              { color: "--warn", value: prog },
              { color: "--crit", value: fail },
            ]}
            size={128}
            th={14}
            center={`${met}/${rows.length}`}
            sub="met"
            label={`${met} of ${rows.length} requirements met, ${prog} in progress, ${fail} not met yet`}
          />
          <div
            style={{
              flex: 1,
              minWidth: 220,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <Key
              items={[
                [{ background: "var(--good)" }, `${met} met`],
                [{ background: "var(--warn)" }, `${prog} in progress`],
                ...(fail
                  ? ([
                      [{ background: "var(--crit)" }, `${fail} not met yet`],
                    ] as [CSSProperties, string][])
                  : []),
              ]}
            />
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>
              The trade count:{" "}
              <b>
                {f.closed} of at least {f.target}
              </b>{" "}
              completed{f.open ? `, ${f.open} open` : ""}. It fills as the week
              goes on, but only with trades that clear every rule.
              {failed.length > 0 && (
                <>
                  {" "}
                  Not met yet:{" "}
                  {failed
                    .map((r) => r.req.split(/[;:]/)[0].replace(/,.*$/, ""))
                    .join("; ")}
                  .
                </>
              )}
            </p>
            <TradeProgress20
              wins={f.wins}
              losses={f.losses}
              open={f.open}
              target={f.target}
            />
          </div>
        </div>
      </Card>

      <Card
        id="checklist"
        title="Requirement by requirement"
        subtitle="Status is computed from live data on every visit"
      >
        <div className="tw-hm">
          <Table
            head={[
              <span key="s" className="sr-only">
                Status
              </span>,
              "Requirement",
              "How it’s met",
              "Check it",
            ]}
            minWidth={720}
            className="wrap-h"
          >
            {gs.map((g) => (
              <Fragment key={g.title}>
                <tr>
                  <th
                    colSpan={4}
                    scope="colgroup"
                    style={{ paddingTop: 18, whiteSpace: "normal" }}
                  >
                    <span className="tw-ov">{g.title}</span>
                    <span
                      className="tw-cs"
                      style={{
                        display: "block",
                        margin: "2px 0 0",
                        fontWeight: 400,
                        textTransform: "none",
                        letterSpacing: 0,
                      }}
                    >
                      {g.lead}
                    </span>
                  </th>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.req}>
                    <td style={{ width: "5%" }}>
                      <StatusIcon
                        kind={r.status}
                        label={STATUS_LABEL[r.status]}
                      />
                    </td>
                    <th
                      scope="row"
                      style={{
                        fontWeight: 600,
                        width: "33%",
                        whiteSpace: "normal",
                      }}
                    >
                      {r.req}
                      {r.now && (
                        <span
                          className="tw-cs"
                          style={{
                            display: "block",
                            margin: "4px 0 0",
                            fontWeight: 400,
                          }}
                        >
                          {STATUS_LABEL[r.status]} · {r.now}
                        </span>
                      )}
                    </th>
                    <td className="tw-mute">{r.how}</td>
                    <td style={{ width: "15%" }}>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 4,
                        }}
                      >
                        {r.check.map((c) => (
                          <Link
                            key={c.href + c.label}
                            className="tw-ext"
                            href={c.href}
                            style={{ whiteSpace: "nowrap" }}
                          >
                            {c.label}
                          </Link>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </Table>
        </div>
        <div className="tw-smf" style={{ flexDirection: "column", gap: 18 }}>
          {gs.map((g) => (
            <section
              key={g.title}
              style={{ display: "flex", flexDirection: "column", gap: 10 }}
            >
              <p className="tw-ov" style={{ margin: 0 }}>
                {g.title}
              </p>
              {g.rows.map((r) => (
                <div
                  key={r.req}
                  className="tw-pane"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "24px minmax(0,1fr)",
                    gap: 10,
                  }}
                >
                  <StatusIcon kind={r.status} label={STATUS_LABEL[r.status]} />
                  <div
                    style={{ display: "flex", flexDirection: "column", gap: 4 }}
                  >
                    <b style={{ fontSize: 13.5 }}>{r.req}</b>
                    <span className="tw-cs" style={{ margin: 0 }}>
                      {STATUS_LABEL[r.status]}
                      {r.now ? ` · ${r.now}` : ""}
                    </span>
                    <span
                      style={{
                        fontSize: 13,
                        color: "var(--ink-2)",
                        lineHeight: 1.5,
                      }}
                    >
                      {r.how}
                    </span>
                    <span
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "4px 14px",
                      }}
                    >
                      {r.check.map((c) => (
                        <Link
                          key={c.href + c.label}
                          className="tw-ext"
                          href={c.href}
                        >
                          {c.label}
                        </Link>
                      ))}
                    </span>
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </Card>
    </ExplainerLayout>
  );
}
