import Link from "next/link";
import { ExplainerLayout } from "@/components/Explainer";
import { Box } from "@/components/explainers/Box";
import { Icon, type IconName } from "@/components/icons";
import { Banner, Card, Chip, Row, StatusIcon } from "@/components/ui";
import { RuleWeek } from "@/components/viz";
import { DEFAULT_RULES, DEFAULT_TUNING, type Rules } from "@/lib/config";
import { rulesAndInbox } from "@/lib/dashboard";
import { getRules, getTuning } from "@/lib/state";
import { fmtIST } from "@/lib/time";
import { pilotWeek } from "@/lib/week";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rules & safety" };

/** The risk guard's checks (src/lib/risk.ts), worded with the values in force. */
function guardRules(r: Rules, stop: number, target: number, threshold: number) {
  const maxEntry = r.max_position_pct - r.entry_buffer_pct;
  return [
    {
      t: `No stock above ${r.max_position_pct}% of the portfolio`,
      d: `New positions are sized to at most ${maxEntry}%, leaving room for the price to rise. A position that drifts above the cap is trimmed back.`,
    },
    { t: "Cash only, never margin", d: `Spending is limited to settled cash minus a ${r.cash_buffer_pct}% buffer. Alpaca’s borrowing power is never used. No short selling, no options.` },
    {
      t: `Sold within ${r.max_hold_days} trading days`,
      d: "The day of purchase counts as day 1. Positions are sold by 01:45 IST on their last day. On the last day of the pilot it buys only if the pilot is still short of its 20-trade target, and not in the last 2.5 hours; everything is sold that day.",
    },
    { t: "Every order needs a news link", d: "An order must point to a stored news item or filing with a working link and a written reason, or it is refused." },
    { t: `Minimum score of ${threshold.toFixed(2)}`, d: "A quiet day is allowed. A trade without a good reason is worse than no trade." },
    {
      t: "Regular hours, liquid stocks",
      d: `Price above $${r.min_price}, average volume above ${(r.min_avg_volume / 1e6).toLocaleString()}M shares a day. No buys in the first 10 minutes or the last hour of the session.`,
    },
    { t: "One position per stock", d: "No adding to a stock already held." },
    { t: "An exit on every position", d: `Each buy is a bracket order with a stop-loss at −${stop}% and a take-profit at +${target}% attached from the start.` },
    { t: `Daily loss limit: ${r.daily_loss_kill_pct}%`, d: "If the portfolio is down more than this on the day, all new buying stops." },
    {
      t: "Careful around big announcements",
      d: `On a Fed, inflation (CPI) or jobs-report day: at most ${r.macro_day_max_pct}% per new position, and no buying from ${r.macro_blackout_before_min} minutes before the release until ${r.macro_blackout_after_min} minutes after.`,
    },
  ];
}

/** Limits no email can pass: RAILS and TUNING_RAILS in src/lib/inbox.ts, plus what is fixed in code. */
const LOCKED: { icon: IconName; t: string; d: string }[] = [
  { icon: "paper", t: "Paper account only", d: "The broker address is fixed to Alpaca’s paper endpoint in code. No live account, ever." },
  { icon: "x", t: "No borrowing, shorts or options", d: "Never, whatever an email says." },
  { icon: "cap", t: "Largest single stock", d: "Between 1% and 25% of the portfolio." },
  { icon: "cash", t: "Cash buffer", d: "At least 2%." },
  { icon: "clock", t: "Holding period", d: "At most 3 trading days." },
  { icon: "power", t: "Daily loss limit", d: "At most 10%." },
  { icon: "bang", t: "Lowest share price", d: "At least $1." },
  { icon: "scoring", t: "Score threshold", d: "Between 0.10 and 0.90." },
  { icon: "stop", t: "Stop-loss / take-profit", d: "1–15% / 1–30%." },
];

const CLASS_LABEL: Record<string, string> = { rule_change: "Rule change", question: "Question", unclear: "Unclear", unrelated: "Unrelated" };

export default async function SafetyPage() {
  const [rules, tuning, ri, pw] = await Promise.all([
    getRules().catch(() => null),
    getTuning().catch(() => null),
    rulesAndInbox().catch(() => null),
    pilotWeek().catch(() => null),
  ]);
  const r = rules ?? DEFAULT_RULES;
  const stop = tuning?.stop_loss_pct ?? DEFAULT_TUNING.stop_loss_pct.value;
  const target = tuning?.take_profit_pct ?? DEFAULT_TUNING.take_profit_pct.value;
  const threshold = tuning?.threshold ?? DEFAULT_TUNING.threshold.value;
  const versions = ri?.versions ?? [];
  const latest = versions[0];
  const latestId = Number(latest?.id ?? 1);
  const email = ri?.emails?.[0];
  const extra: string[] = [
    ...(r.excluded_tickers.length ? [`Excluded stocks: ${r.excluded_tickers.join(", ")}`] : []),
    ...(r.excluded_sectors.length ? [`Excluded sectors: ${r.excluded_sectors.join(", ")}`] : []),
    ...(r.allowed_event_types ? [`Only these event types: ${r.allowed_event_types.join(", ")}`] : []),
    ...r.custom_instructions.map((x) => `Instruction from Karthik: ${x}`),
  ];
  const weekVersions = (versions.length ? [...versions].reverse() : [{ id: 1, effective_at: null }]).map((v) => ({
    v: `v${v.id}`,
    pos: Math.max(0, (v.effective_at && pw?.pos(v.effective_at)) || 0),
    when: v.effective_at ? fmtIST(v.effective_at) : "Start",
    current: Number(v.id) === latestId,
  }));

  return (
    <ExplainerLayout
      href="/safety"
      kicker="How Tripwire works · Safety"
      title="Ten rules no headline can talk it out of"
      sub="The committee’s biggest fear is one bad decision that wipes out the portfolio. So Tripwire’s limits live in plain code that runs after the AI has spoken. The AI can suggest a trade; the risk guard can block it or make it smaller, and can never force one. Instructions hidden inside news text are ignored."
      sections={[
        { id: "live", title: "Live rule version" },
        { id: "rules", title: "The 10 hard rules" },
        { id: "email", title: "Changing a rule" },
        { id: "locked", title: "Locked limits" },
        { id: "unattended", title: "Unattended week" },
      ]}
    >
      <Card id="live" title="Live rule version">
        <Row layout="1-1" style={{ gap: 20, alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span
              style={{
                flex: "0 0 64px",
                width: 64,
                height: 64,
                borderRadius: 20,
                background: "var(--ink)",
                color: "var(--page)",
                display: "grid",
                placeItems: "center",
                fontFamily: "var(--mono)",
                fontWeight: 600,
                fontSize: 20,
              }}
            >
              v{latestId}
            </span>
            <div>
              <b style={{ fontSize: 16 }}>Rule version {latestId} is live</b>
              <p className="tw-cs" style={{ margin: "2px 0 0" }}>
                {latest?.effective_at ? `Since ${fmtIST(latest.effective_at)} · ` : ""}
                {latest?.summary ? `“${latest.summary}”` : "Starting rules (brief)"}
                {latest?.source_email_id ? ", from a verified email" : ""}
              </p>
              <Link className="tw-ext" href="/karthik" style={{ display: "inline-block", marginTop: 6, fontSize: 12.5 }}>
                Full rule history →
              </Link>
            </div>
          </div>
          <div>{pw && <RuleWeek days={pw.shortDays} versions={weekVersions} />}</div>
        </Row>
      </Card>

      <Card id="rules" title="The 10 hard rules" subtitle="Checked in this order before every buy. Values are the ones in force right now, including any change Karthik has emailed.">
        <div className="rule10">
          {guardRules(r, stop, target, threshold).map((x, i) => (
            <div key={x.t}>
              <span className="r10n">{String(i + 1).padStart(2, "0")}</span>
              <div style={{ minWidth: 0 }}>
                <b style={{ fontSize: 13.5 }}>{x.t}</b>
                <div className="tw-cs" style={{ margin: "1px 0 0", lineHeight: 1.45 }}>
                  {x.d}
                </div>
              </div>
              <StatusIcon kind="ok" label="In force" />
            </div>
          ))}
        </div>
        {extra.length > 0 && (
          <div className="tw-pane" style={{ marginTop: 12 }}>
            <b style={{ fontSize: 13.5 }}>Added by Karthik’s emails</b>
            <ul className="tw-cs" style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {extra.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="tw-cs" style={{ marginTop: 14 }}>
          Every buy is checked against all ten. One failure is enough to skip the trade; the rule and the reason are logged under “Signals not bought”.
          Also: at most {r.max_open_positions} open positions and {r.max_new_positions_per_day} new positions a day, so cash keeps turning over toward the{" "}
          {r.min_trades_target}-trade minimum.
        </p>
      </Card>

      <Card id="email" title="Changing a rule by email" subtitle="Karthik will change the pilot’s conditions by email during the week. Tripwire follows a verified change from that moment on.">
        <div className="proc">
          {[
            ["Email arrives", "Checked every hour, at :05"],
            ["Verify sender", "Anchorline’s known addresses, with passing authentication headers"],
            ["Classify", "Rule change, question, unclear or unrelated"],
            ["Check limits", "Clamped to the locked limits; the reply says so"],
            ["Apply as a version", "A new rule version, in force at once; positions trimmed if needed"],
            ["Reply and log", "Karthik gets a confirmation of exactly what changed"],
          ].map(([a, b], i) => (
            <div key={a}>
              <span className="pn">{String(i + 1).padStart(2, "0")}</span>
              <b>{a}</b>
              <small>{b}</small>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 14 }}>
          <Banner kind="unk">
            <b>Not verified?</b> The email is logged and nothing changes. A forged sender is ignored.
          </Banner>
        </div>
        <Row layout="3" style={{ marginTop: 12 }}>
          <Box title="Who can change them" tag="Code">
            Only Anchorline’s known addresses (the squad address and the mesaschool.co domain), and only when the email’s authentication headers pass.
            A forged sender is logged and ignored.
          </Box>
          <Box title="What happens" tag="AI">
            Gemini turns the email into a structured change, such as a 5% cap or an excluded sector. Code saves it as a new rule version, applies it at
            once, trims positions if needed and replies to confirm.
          </Box>
          <Box title="If it’s unclear" tag="Email">
            The current rules stay in place and Tripwire replies asking what Karthik meant. Questions get an answer; unrelated emails are logged only.
          </Box>
        </Row>
        <div className="tw-pane" style={{ marginTop: 12, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span className="tw-lbl">Latest</span>
          {email ? (
            <>
              <b style={{ fontSize: 13.5 }}>{String(email.subject ?? "(no subject)")}</b>
              <span className="tw-faint" style={{ fontSize: 12 }}>
                {fmtIST(email.received_at)}
              </span>
              <Chip style={{ paddingLeft: 4 }}>
                <StatusIcon kind={email.auth_pass ? "ok" : "fail"} label={email.auth_pass ? "Verified" : "Not verified"} />
                {email.auth_pass ? "Verified" : "Not verified"}
              </Chip>
              {email.classification && <Chip>{CLASS_LABEL[String(email.classification)] ?? String(email.classification)}</Chip>}
              {email.action_taken && <Chip>{String(email.action_taken)}</Chip>}
              <Chip style={{ paddingLeft: 4 }}>
                <StatusIcon kind={email.reply_sent ? "ok" : "unk"} label={email.reply_sent ? "Replied" : "No reply"} />
                {email.reply_sent ? "Replied" : "No reply"}
              </Chip>
            </>
          ) : (
            <span className="tw-mute" style={{ fontSize: 13 }}>
              No emails received yet.
            </span>
          )}
        </div>
      </Card>

      <Card id="locked" title="Limits no email can override" subtitle="Locked in code. Even a verified email is clamped to these; if a request goes further, Tripwire applies the limit and says so in its reply.">
        <div className="lock">
          {LOCKED.map((l) => (
            <div key={l.t}>
              <span
                style={{ flex: "0 0 38px", width: 38, height: 38, borderRadius: 12, background: "var(--surface-2)", display: "grid", placeItems: "center" }}
              >
                <Icon name={l.icon} size={19} />
              </span>
              <div>
                <b style={{ fontSize: 13.5 }}>{l.t}</b>
                <div className="tw-cs" style={{ margin: "1px 0 0" }}>
                  {l.d}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card id="unattended" title="Built for an unattended week">
        <Row layout="4">
          <Box title="Exits run first">Each 15-minute cycle sells, trims and enforces time limits before it reads any new news, so slow AI calls can never delay a sell.</Box>
          <Box title="Safe to repeat">Every job can run late or twice without doubling an order. Orders carry a unique ID tied to their signal.</Box>
          <Box title="Backups">The daily report has a backup run at 19:30 IST. Forced exits run at 01:45 IST, and every 15-minute cycle in the last 45 minutes of the session repeats the same time-limit check, so one missed run doesn’t leave a position open.</Box>
          <Box title="Time limits on AI">A slow AI answer is cut off and retried on a faster model, so every job finishes inside its time limit.</Box>
        </Row>
      </Card>
    </ExplainerLayout>
  );
}
