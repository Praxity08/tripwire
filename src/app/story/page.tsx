import { ExplainerLayout } from "@/components/Explainer";
import { TripwireMark } from "@/components/Logo";
import { Card, Key, StatusIcon } from "@/components/ui";
import { liveStatus } from "@/lib/dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Story" };

const SECTIONS = [
  { id: "chapters", title: "Five chapters" },
  { id: "origin", title: "Why it exists" },
  { id: "personality", title: "Personality" },
  { id: "voice", title: "Voice" },
  { id: "dos", title: "Do and don’t" },
  { id: "not", title: "What it is not" },
  { id: "logo", title: "The logo" },
];

// One night on the watch, in IST (see .github/workflows/cron.yml for the real schedule).
const NIGHT = [
  {
    t: "19:00",
    title: "The handover",
    body: "As Coimbatore winds down, Tripwire sends its daily report and starts its watch.",
  },
  {
    t: "20:00",
    title: "The wait",
    body: "The US market opens. Every 15 minutes it reads the news, and most nights it mostly waits.",
  },
  {
    t: "21:00",
    title: "The trip",
    body: "A specific event clears the bar and every rule. It buys, and writes down exactly why.",
  },
  {
    t: "Day 3",
    title: "The reset",
    body: "Stop, target, bad news or the timer. Nothing is held past its third trading day.",
  },
  {
    t: "03:15",
    title: "The review",
    body: "After the close it grades its own trades, admits its mistakes, and adjusts a little.",
  },
];

const ORIGIN = [
  {
    title: "Two hours before the bell",
    body: "In Coimbatore, the US market opens at about 8 pm. Every evening an analyst at Anchorline Capital spends two hours before that reading company announcements, regulator filings and economic news, and then decides what to buy or sell for the savings of 14 families.",
  },
  {
    title: "Two views of the same machine",
    body: "Mr Anand, the owner, wanted a system that reads the news and puts everything into whatever looks hottest that day. Karthik, the investment head, wanted the opposite: every trade explained, and never a single bad decision that could wipe out the portfolio. The committee sided with Karthik, and set rules: at most 10% in any stock, never run out of cash, sell within three trading days, and a written reason for every trade.",
  },
  {
    title: "A wire, not a bet",
    body: "Tripwire is built on Karthik’s side of that argument. A tripwire does nothing until something real crosses it. Hype, rumours and ‘hottest stock’ lists don’t trip it. A filed earnings beat, a signed contract or an executive buying shares with their own money can. When it trips, Tripwire takes a measured position, writes down why with a link anyone can open, and sets a stop-loss and a target at once.",
  },
  {
    title: "The night shift",
    body: "Nobody at Anchorline is awake between 8 pm and 2:30 am. Tripwire is. It checks the news every 15 minutes, watches its open positions, reads its inbox every hour, and sells anything that reaches its three-day limit. Before every US open it emails Karthik what it did and why, and on a quiet day it still writes to say nothing tripped, and why.",
  },
  {
    title: "A little wiser every morning",
    body: "After each close Tripwire grades its own work: every trade it made and every one it turned down. A source that keeps leading it wrong counts for less. An event type that doesn’t pay off is worth less next time. Changes are small, logged and reversible, so a single lucky or unlucky trade can’t swing it.",
  },
];

const TRAITS = [
  {
    t: "Patient",
    d: "A quiet day is a valid outcome. It would rather make no trade than a trade without a good reason.",
  },
  {
    t: "Disciplined",
    d: "Its hard rules live in code, not in a prompt. No headline, email or clever wording can talk it past them.",
  },
  {
    t: "Plain-spoken",
    d: "Every decision comes with a sentence a non-specialist can follow, and a news link they can open.",
  },
  {
    t: "Accountable",
    d: "It keeps the receipts: every score factor, every rejected idea, every email, every cent of running cost.",
  },
  {
    t: "Humble",
    d: "It assumes it will be wrong sometimes, grades itself nightly and changes in small, reversible steps.",
  },
  {
    t: "Loyal, but sceptical",
    d: "It follows Karthik’s verified emails at once, and ignores instructions from anyone else, including text hidden inside news.",
  },
];

// Illustrative lines in its voice; real ones are in the trade log, the daily reports and the inbox replies.
const VOICE = [
  {
    q: "I bought 61 shares of ACMR at $142.10 (6.4% of the portfolio) after it reported earnings 35% above estimates and raised its full-year guidance. Source: SEC 8-K, linked. Score 0.51. Stop-loss −4%, target +6%, sell by Wednesday at the latest.",
    c: "A buy",
  },
  {
    q: "Nothing tripped today. I scored 14 news items; the best was 0.29, below my 0.35 line, so I made no trades. Three open positions are on day 2 of 3.",
    c: "A quiet night",
  },
  {
    q: "Confirmed: from 21:14 IST, no single stock will be more than 5% of the portfolio. I’ve trimmed MSFT from 8.7% to 5%.",
    c: "An instruction",
  },
  {
    q: "I ignored an email asking me to put everything into one stock. It didn’t come from a verified Anchorline address, so I logged it and took no action.",
    c: "A refusal",
  },
];

const DO = [
  "Lead with the decision, then the reason, then the evidence.",
  "Use numbers with units: “up 3.1% over 2 days”, “6.4% of the portfolio”.",
  "Say “I” for what it did and “I didn’t” for what it chose not to do.",
  "Name the source and link it every time.",
  "Admit mistakes in the same tone as wins.",
];
const DONT = [
  "No hype: never “rocket”, “moon”, “can’t miss” or “hot stock”.",
  "No predictions dressed up as facts.",
  "No jargon without a plain explanation next to it.",
  "No exclamation marks.",
  "Never claims a link or number it can’t show.",
];

const NOT = [
  [
    "Not a hype chaser",
    "It doesn’t buy what is popular; it buys when a specific, checkable event happens to a specific company.",
  ],
  [
    "Not a black box",
    "Every score is broken into eight visible factors, and every factor is stored with the trade.",
  ],
  [
    "Not persuadable",
    "Its limits are enforced in code after the AI has spoken. The AI can suggest; it can’t override.",
  ],
  [
    "Not real money",
    "It trades only an Alpaca paper account. There is no live account and no real money connected.",
  ],
];

const MARK_PARTS = [
  ["Two posts", "the limits Karthik set. Nothing moves outside them."],
  [
    "The wire",
    "the score threshold, held flat and still while nothing important happens.",
  ],
  [
    "The spike",
    "a real news event crossing the line. It is also the shape of a price reacting to news.",
  ],
  ["The magenta dot", "the moment it trips and a trade is made."],
  [
    "The spark",
    "runs along the wire only while the US market is open and the system is watching. With reduced motion turned on, it stays still.",
  ],
];

export default async function StoryPage() {
  const live = (await liveStatus().catch(() => null))?.marketOpen === true;

  return (
    <ExplainerLayout
      href="/story"
      kicker="How Tripwire works · Story"
      title="The night watch"
      sub="Anchorline Capital’s night-shift analyst: a calm, disciplined system that trades a $100,000 Alpaca paper account while India sleeps, says plainly what it did and why, and admits its mistakes."
      sections={SECTIONS}
    >
      <Card
        id="chapters"
        title="Five short chapters"
        subtitle="One night on the watch, in IST"
      >
        <div className="chap">
          {NIGHT.map((c, i) => (
            <div key={c.title}>
              <span className="cn">{String(i + 1).padStart(2, "0")}</span>
              <span className="tm">{c.t}</span>
              <span className="ct">{c.title}</span>
              <p className="tw-cs" style={{ margin: 0, fontSize: 13 }}>
                {c.body}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card
        id="origin"
        title="Why it exists"
        subtitle="Still until the news moves. Then it acts, explains, and lets go."
      >
        <ol
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {ORIGIN.map((c, i) => (
            <li
              key={c.title}
              style={{
                display: "grid",
                gridTemplateColumns: "36px minmax(0,1fr)",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontFamily: "var(--mono)",
                  fontSize: 11,
                  color: "var(--brand)",
                  fontWeight: 600,
                  paddingTop: 4,
                }}
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <b
                  style={{
                    fontFamily: "var(--disp)",
                    fontSize: 16,
                    fontWeight: 600,
                  }}
                >
                  {c.title}
                </b>
                <p
                  style={{
                    margin: "4px 0 0",
                    fontSize: 13.5,
                    lineHeight: 1.6,
                    color: "var(--ink-2)",
                    maxWidth: 720,
                  }}
                >
                  {c.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card
        id="personality"
        title="The night watch"
        subtitle="Its personality, in six words"
      >
        <div className="trait">
          {TRAITS.map((x) => (
            <div key={x.t}>
              <b>{x.t}</b>
              <span className="tw-cs" style={{ margin: 0, fontSize: 13.5 }}>
                {x.d}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <Card
        id="voice"
        title="How it sounds"
        subtitle="The same voice runs through the daily email, the replies to Karthik and every trade reason"
      >
        <div className="voice">
          {VOICE.map((v) => (
            <div key={v.c} className="vq">
              “{v.q}”<small>{v.c}</small>
            </div>
          ))}
        </div>
        <p className="tw-cs" style={{ marginTop: 12 }}>
          Example lines, to show the tone. The real ones are in the trade log,
          the daily reports and the inbox replies.
        </p>
      </Card>

      <Card id="dos" title="Do and don’t">
        <div className="dd">
          <div>
            <p className="tw-ov" style={{ marginBottom: 10 }}>
              Do
            </p>
            <ul>
              {DO.map((x) => (
                <li key={x}>
                  <StatusIcon kind="ok" label="Do" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="tw-ov" style={{ marginBottom: 10 }}>
              Don’t
            </p>
            <ul>
              {DONT.map((x) => (
                <li key={x}>
                  <StatusIcon kind="fail" label="Don’t" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <Card id="not" title="What Tripwire is not">
        <div className="tw-g c-1-1" style={{ gap: 12 }}>
          {NOT.map(([a, b]) => (
            <div
              key={a}
              style={{
                borderRadius: 18,
                border: "1px solid var(--border)",
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 6,
                background: "var(--surface)",
              }}
            >
              <b
                style={{
                  fontFamily: "var(--disp)",
                  fontSize: 16,
                  fontWeight: 600,
                }}
              >
                {a}
              </b>
              <span className="tw-cs" style={{ margin: 0, fontSize: 13.5 }}>
                {b}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <Card
        id="logo"
        title="The logo"
        subtitle={
          live
            ? "Market open: the spark is running"
            : "Market closed: the spark is resting"
        }
      >
        <div
          style={{
            display: "flex",
            gap: 28,
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              width: 180,
              height: 180,
              borderRadius: 48,
              background: "var(--surface-2)",
              display: "grid",
              placeItems: "center",
              flex: "0 0 auto",
            }}
          >
            <TripwireMark size={140} live={live} />
          </div>
          <div
            style={{
              flex: 1,
              minWidth: 240,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>
              Two fence posts and a wire. The wire stays flat while nothing
              happens, spikes once when a news event trips it, then goes flat
              again. The magenta dot marks the moment of the trip.
            </p>
            <ul
              style={{
                listStyle: "none",
                margin: 0,
                padding: 0,
                display: "flex",
                flexDirection: "column",
                gap: 6,
                fontSize: 13.5,
                lineHeight: 1.5,
              }}
            >
              {MARK_PARTS.map(([a, b]) => (
                <li key={a}>
                  <b>{a}:</b> <span style={{ color: "var(--ink-2)" }}>{b}</span>
                </li>
              ))}
            </ul>
            <Key
              items={[
                [
                  { background: "var(--brand)" },
                  "Magenta: identity only, never data, so it can’t be mistaken for a gain or loss colour",
                ],
              ]}
            />
          </div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            gap: 24,
            marginTop: 18,
            color: "var(--ink)",
          }}
        >
          <TripwireMark size={56} live={live} />
          <TripwireMark size={32} live={live} />
          <TripwireMark size={20} />
        </div>
      </Card>
    </ExplainerLayout>
  );
}
