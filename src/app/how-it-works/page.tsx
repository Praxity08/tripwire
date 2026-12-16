import Link from "next/link";
import { ExplainerLayout } from "@/components/Explainer";
import { Box } from "@/components/explainers/Box";
import { FlowVertical } from "@/components/FlowVertical";
import { TripwireMark } from "@/components/Logo";
import { Card, Key, Row, Table, Tag } from "@/components/ui";
import { Funnel, ScheduleStrip, type ScheduleLane } from "@/components/viz";
import { DEFAULT_RULES, DEFAULT_TUNING } from "@/lib/config";
import { funnel, health, liveStatus, rulesAndInbox } from "@/lib/dashboard";
import { getRules, getTuning } from "@/lib/state";

export const dynamic = "force-dynamic";
export const metadata = { title: "How it works" };

const STEPS: { title: string; kind: "AI" | "Code" | "Broker"; body: string; more?: { href: string; label: string } }[] = [
  {
    title: "Collect & filter",
    kind: "Code",
    body: "Every 15 minutes Tripwire pulls company news from Alpaca (Benzinga), new 8-K filings and Form 4 insider trades from the SEC, earnings estimates from Finnhub and live prices. Each item is stored with its original link. Price-target chatter, market roundups and repeats of a story it has already scored are set aside before any AI cost is spent.",
  },
  {
    title: "Read and measure",
    kind: "AI",
    body: "Gemini reads each remaining story and returns a fixed set of fields: which company, what kind of event, good or bad, how clear it is, and a one-paragraph reason. In parallel, code measures everything that data can settle: the earnings surprise from actual vs expected results, the company’s size, how fresh the news is in market hours, how far the price has already moved, trading volume and the whole market’s direction.",
    more: { href: "/scoring", label: "The scoring rubric" },
  },
  {
    title: "Score",
    kind: "Code",
    body: "Eight factors are multiplied into one score, usually between 0 and about 1.2. Because they multiply, one weak factor, such as stale news or a stock that has already jumped, drags the whole score down. A second independent source adds 0.1.",
    more: { href: "/scoring#factors", label: "Every factor explained" },
  },
  {
    title: "Above the line?",
    kind: "Code",
    body: "Only scores at or above the threshold (0.11, recalibrated on 16 Dec after the first night showed real scores run lower) go further. Everything below is saved as a rejected idea with its score, and checked later to see whether Tripwire missed something.",
  },
  {
    title: "Risk guard",
    kind: "Code",
    body: "Ten hard rules in plain code have the final say: at most 10% in any one stock, cash only with a buffer, price above $5 and enough trading volume, one position per stock, a working news link, regular hours, a daily loss limit, quieter sizing around big economic announcements, and Karthik’s latest rules. The guard can block or shrink an order, never force one.",
    more: { href: "/safety#rules", label: "All ten rules" },
  },
  {
    title: "Buy on the paper account",
    kind: "Broker",
    body: "The order goes to Alpaca’s paper endpoint as a bracket order, so a stop-loss (−4% at the start) and a take-profit (+6%) are attached from the first second. Position size grows with the score: 5% of the portfolio at the threshold, up to 9% for the strongest signals (the 10% limit minus a 1% buffer, at the starting rules).",
  },
  {
    title: "Exit",
    kind: "Broker",
    body: "A position closes on the first of: its stop-loss, its take-profit, bad news about the company, a stock or sector Karthik has excluded, or the three-trading-day timer. On the last day of the pilot everything is sold, so every trade counts as completed.",
  },
  {
    title: "Learn overnight",
    kind: "AI",
    body: "After the close, code grades every closed trade against the market and every rejected idea against what the stock then did, and labels each mistake. Then small, logged updates follow: source trust, event-type impact, the threshold, stop and target levels. Gemini writes up to three short lessons for the next day. Any change that makes results worse is undone.",
    more: { href: "/learning", label: "The learning loop" },
  },
];

type PartTag = "AI" | "Code" | "Broker" | "Email" | "Data";
const PARTS: { name: string; tag: PartTag; does: string }[] = [
  { name: "Signal engine", tag: "AI", does: "Reads each story: company, event type, direction, confidence and the written reason. Judges surprise only when it can’t be calculated." },
  { name: "Instruction filter", tag: "AI", does: "Turns a verified email from Karthik into a structured rule change; code then clamps it to safe limits." },
  { name: "Learning loop", tag: "AI", does: "Code grades results and makes bounded changes; Gemini writes short lessons that expire after three days." },
  { name: "Enrichment", tag: "Code", does: "Measures earnings surprise, company size, freshness, room to move, relative volume and market direction." },
  { name: "Event study", tag: "Code", does: "Measured how stocks actually moved after each event type in recent months, and sets each type’s impact value." },
  { name: "Risk guard", tag: "Code", does: "Applies the ten hard rules before any order. Final say over every trade." },
  { name: "Scheduler", tag: "Code", does: "GitHub Actions calls each job on time, with backups. Every job is safe to run late or twice." },
  { name: "Broker", tag: "Broker", does: "Alpaca paper account only (the address is fixed in code): bracket buys, sells, fills and positions." },
  { name: "Daily report", tag: "Email", does: "Emails Karthik before each US open: buys, sells, reasons, results, what changed, and cost. Quiet days included." },
  { name: "Database", tag: "Data", does: "Neon Postgres: every news item, score factor, trade, rule version, email, lesson and AI cost." },
];
const WHO: { tag: PartTag; name: string }[] = [
  { tag: "AI", name: "Google Gemini" },
  { tag: "Code", name: "Tripwire" },
  { tag: "Broker", name: "Alpaca paper" },
  { tag: "Email", name: "Inbox and outbox" },
  { tag: "Data", name: "History" },
];

/** IST hour of each run, counted from midnight of the evening (values past 24 are after midnight). Source: .github/workflows/cron.yml */
const SCHEDULE: { ist: string; job: string; what: string; lane: string; at?: number[] }[] = [
  { ist: "17:30", job: "daily_prep", what: "Earnings calendar and estimates, company profiles, average volumes", lane: "Prep", at: [17.5] },
  { ist: "18:00", job: "premarket_scan", what: "Overnight news and filings scored into a shortlist", lane: "Premarket scan", at: [18] },
  { ist: "19:00", job: "daily_report", what: "Email to Karthik (19:30 backup)", lane: "Daily report", at: [19, 19.5] },
  { ist: "20:15", job: "open_entries", what: "Shortlist re-checked against live prices and volume, then bought", lane: "Open entries", at: [20.25] },
  { ist: "20:30–02:15", job: "intraday_cycle", what: "Every 15 min: exits first, then new news → score → guard → buy", lane: "15-min cycle" },
  { ist: "Hourly", job: "inbox_check", what: "Verified rule changes applied and replied to", lane: "Inbox", at: [17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27].map((h) => h + 5 / 60) },
  { ist: "01:45", job: "forced_exits", what: "Positions at their 3-day limit sold; everything sold on the last day", lane: "Forced exits", at: [25.75] },
  { ist: "03:00", job: "eod_reconcile", what: "Fills, profit and loss, source trust, portfolio value, the day’s AI cost", lane: "Reconcile", at: [27] },
  { ist: "03:15", job: "daily_review", what: "The learning loop", lane: "Daily review", at: [27.25] },
];

/** Hours since midnight IST of the current evening (an evening runs 12:00 IST → 12:00 IST next day), and that midnight as a Date. */
function eveningClock(now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const h = (Number(p.hour) % 24) + Number(p.minute) / 60;
  const hours = h < 12 ? h + 24 : h;
  return { hours, midnight: new Date(now.getTime() - hours * 3_600_000) };
}

export default async function HowItWorks() {
  const [f, rules, tuning, ri, h, live] = await Promise.all([
    funnel().catch(() => null),
    getRules().catch(() => null),
    getTuning().catch(() => null),
    rulesAndInbox().catch(() => null),
    health().catch(() => null),
    liveStatus().catch(() => ({ marketOpen: null, lastRun: null })),
  ]);
  const open = live.marketOpen === true;
  const r = rules ?? DEFAULT_RULES;
  const threshold = tuning?.threshold ?? DEFAULT_TUNING.threshold.value;
  const stop = tuning?.stop_loss_pct ?? DEFAULT_TUNING.stop_loss_pct.value;
  const target = tuning?.take_profit_pct ?? DEFAULT_TUNING.take_profit_pct.value;
  const counts = {
    news: Number(f?.news ?? 0),
    readByAi: Number(f?.read_by_ai ?? 0),
    signals: Number(f?.signals ?? 0),
    aboveThreshold: Number(f?.above_threshold ?? 0),
    bought: Number(f?.bought ?? 0),
  };

  // Tonight's schedule: a run counts as done only if job_runs shows that job started at or after its slot this evening.
  const clock = eveningClock();
  const lastStart = new Map<string, number>((h?.jobs ?? []).map((j) => [String(j.job), new Date(j.started_at).getTime()]));
  const ranSince = (job: string, at: number) => (lastStart.get(job) ?? 0) >= clock.midnight.getTime() + (at - 10 / 60) * 3_600_000;
  const lanes: ScheduleLane[] = SCHEDULE.map((s) =>
    s.at
      ? { name: s.lane, runs: s.at.map((at) => ({ at, done: at <= clock.hours && ranSince(s.job, at) })) }
      : { name: s.lane, ticks: { from: 20.5, to: 26.25, every: 0.25 } },
  );

  return (
    <ExplainerLayout
      href="/how-it-works"
      kicker="How Tripwire works · How it works"
      title="From a headline to a sell order"
      sub={
        <>
          Tripwire splits the work between two kinds of parts. <b>Gemini</b> reads and judges what only language can settle: what the news says and
          how clear it is. <b>Plain code</b> measures everything else, enforces every rule and places every order. The AI can suggest a trade; it can
          never force one.
        </>
      }
      wide
      sections={[
        { id: "mark", title: "The mark" },
        { id: "flow", title: "The flowchart" },
        { id: "steps", title: "Eight steps" },
        { id: "funnel", title: "The funnel" },
        { id: "email", title: "When Karthik emails" },
        { id: "who", title: "Who does what" },
        { id: "schedule", title: "The schedule" },
        { id: "stack", title: "Built with" },
      ]}
    >
      <Card id="mark" title="The mark" subtitle="What the logo shows, and what it is doing right now">
        <div className="ov-mark">
          <div className="ov-art" aria-hidden="true">
            <div className="ov-tile">
              <TripwireMark size={260} live={open} />
            </div>
            <div className="ov-cap">
              <span className="tw-dot" style={open ? undefined : { background: "var(--ink-3)", animation: "none" }} />
              <span>{open ? "On watch · market open" : live.marketOpen === false ? "Resting · market closed" : "Waiting for market status"}</span>
            </div>
          </div>
          <div className="ov-mark-copy">
            <p className="tw-sub" style={{ margin: 0 }}>
              The flat lines are Tripwire waiting. The peak is a news event strong enough to trip it, and the red dot is the trip point: a trade.
            </p>
            <p className="tw-sub" style={{ margin: 0 }}>
              While the US market is open, a red spark runs along the wire and the dot pulses: the system is on watch. When the market is closed, the mark
              rests, still.
            </p>
          </div>
        </div>
      </Card>

      <Card id="flow" title="From headline to sell order" subtitle="The whole chain, top to bottom: one pass of the 15-minute cycle, plus the nightly loop">
        <FlowVertical
          counts={counts}
          threshold={threshold}
          stop={stop}
          target={target}
          maxPositionPct={r.max_position_pct}
          maxHoldDays={r.max_hold_days}
          ruleVersion={Number(ri?.versions?.[0]?.id ?? 1)}
        />
        <Key
          style={{ marginTop: 18 }}
          items={[
            [{ background: "var(--ink)" }, "Decision points"],
            [{ border: "1.5px dashed var(--ink-2)", background: "transparent" }, "Gate"],
            [{ border: "1.5px dashed var(--border-2)", background: "transparent" }, "What happens on the side"],
            [{ background: "var(--brand)", width: 14, height: 2 }, "Nightly feedback loop"],
            [{ display: "none" }, "Counts: last 24 h"],
          ]}
        />
      </Card>

      <Card id="steps" title="Eight steps" subtitle="The numbers match the flowchart’s main stages">
        <ol className="st-list">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span className="st-num">{i + 1}</span>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <b>{s.title}</b>
                  <Tag>{s.kind}</Tag>
                </div>
                <p className="tw-cs" style={{ margin: "4px 0 0", lineHeight: 1.45 }}>
                  {s.body}
                </p>
                {s.more && (
                  <Link className="tw-ext" href={s.more.href} style={{ display: "inline-block", marginTop: 6, fontSize: 12.5 }}>
                    {s.more.label} →
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card id="funnel" title="What the funnel looks like" subtitle="The last 24 hours">
        <Funnel
          steps={[
            { label: "News collected", value: counts.news },
            { label: "Read by AI", value: counts.readByAi },
            { label: "Signals scored", value: counts.signals },
            { label: "Above threshold", value: counts.aboveThreshold },
            { label: "Bought", value: counts.bought },
          ]}
        />
        <p className="tw-cs" style={{ marginTop: 14 }}>
          Most news never becomes a trade, by design.
        </p>
      </Card>

      <Card id="email" title="When Karthik emails" subtitle="The brief says Karthik will change the pilot’s conditions by email during the week, and other emails may arrive too">
        <Row layout="4">
          <Box title="1 · Check the sender" tag="Code">
            Only Anchorline’s known addresses count, and the email’s authentication headers must pass, so a forged sender is ignored.
          </Box>
          <Box title="2 · Understand it" tag="AI">
            Gemini classifies it: a rule change, a question, unclear, or unrelated. A change becomes a structured update, like a 5% cap.
          </Box>
          <Box title="3 · Clamp and apply" tag="Code">
            Code keeps it inside safety limits, saves a new rule version with a timestamp, and applies it from that moment, trimming positions if needed.
          </Box>
          <Box title="4 · Reply" tag="Email">
            Tripwire confirms exactly what changed. If the email is unclear, it keeps the current rules and asks what Karthik meant.
          </Box>
        </Row>
        <p className="tw-cs" style={{ marginTop: 14 }}>
          Details: <Link className="tw-ext" href="/safety#email">Rules &amp; safety</Link>. Every email and what was done with it is listed on the{" "}
          <Link className="tw-ext" href="/karthik">Investment head</Link> dashboard.
        </p>
      </Card>

      <Card id="who" title="Who does what" subtitle="Ten parts, grouped by who does the work">
        <div className="who">
          {WHO.map((w) => (
            <div key={w.tag}>
              <span>
                <Tag>{w.tag}</Tag>
              </span>
              <b>{w.name}</b>
              <ul>
                {PARTS.filter((p) => p.tag === w.tag).map((p) => (
                  <li key={p.name}>
                    <b style={{ color: "var(--ink)", fontWeight: 600 }}>{p.name}.</b> {p.does}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>

      <Card id="schedule" title="The night, in IST" subtitle="The US market is open from about 20:00 to 02:30 IST in December. No one needs to be awake.">
        <ScheduleStrip lanes={lanes} now={clock.hours} />
        <div style={{ marginTop: 18 }}>
          <Table head={["Time (IST)", "Job", "What happens"]} minWidth={520}>
            {SCHEDULE.map((s) => (
              <tr key={s.job}>
                <td className="n" style={{ whiteSpace: "nowrap" }}>
                  {s.ist}
                </td>
                <th scope="row">
                  <code style={{ fontFamily: "var(--mono)", fontSize: 12.5 }}>{s.job}</code>
                </th>
                <td className="tw-mute">{s.what}</td>
              </tr>
            ))}
          </Table>
        </div>
      </Card>

      <Card id="stack" title="Built with">
        <Row layout="4">
          <Box title="Next.js on Vercel">The dashboard and the job endpoints, in one app.</Box>
          <Box title="Neon Postgres">Every record the dashboard and the learning loop use.</Box>
          <Box title="Google Gemini">Flash-Lite reads the news; Flash handles emails and lessons. Cost logged per call.</Box>
          <Box title="Alpaca, SEC, Finnhub">Paper broker and market data; official filings; earnings estimates. All free tiers.</Box>
        </Row>
      </Card>
    </ExplainerLayout>
  );
}
