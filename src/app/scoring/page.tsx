import { ExplainerLayout } from "@/components/Explainer";
import { Box } from "@/components/explainers/Box";
import { Card, Chip, Row, Stat, Kpis, Table, Tag } from "@/components/ui";
import { ScoreStrip } from "@/components/viz";
import {
  BUYABLE_EVENTS,
  DEFAULT_RULES,
  DEFAULT_TUNING,
  EVENT_LABELS,
  EVENT_TYPES,
  SOURCE_KINDS,
  SOURCE_LABELS,
  STARTING_IMPACT,
  STARTING_TRUST,
} from "@/lib/config";
import { maxEntryPct } from "@/lib/risk";
import {
  combineScore,
  earningsSurprise,
  freshness,
  marketConfirmation,
  marketRegime,
  positionPct,
  roomToMove,
  sizeFactor,
} from "@/lib/scoring";
import { getImpacts, getRules, getTrust, getTuning } from "@/lib/state";

export const dynamic = "force-dynamic";
export const metadata = { title: "Scoring rubric" };

const FACTORS: {
  name: string;
  who: "AI" | "Code";
  whoNote?: string;
  question: string;
  how: string;
  range: string;
}[] = [
  {
    name: "Impact",
    who: "Code",
    question: "How much does this kind of event usually move a stock?",
    how: "Each event type’s value comes from an event study of how stocks really moved after it, times a company-size factor: a deal worth 5% of the company’s value scores in full; without an amount, under $10B → 1.0, $10–200B → 0.8, over $200B → 0.6. Gemini only picks the event type.",
    range: "0–1",
  },
  {
    name: "Surprise",
    who: "Code",
    whoNote: "AI if no estimate",
    question: "Was it new, or already expected?",
    how: "For earnings it is calculated: 0.6 × EPS beat % + 0.4 × revenue beat %, mapped so a 7% blended beat scores 1.0; raised guidance adds 0.2. A miss is bad news and never bought. For other news, or when no estimate exists, Gemini judges it.",
    range: "0.3–1",
  },
  {
    name: "Confidence",
    who: "AI",
    question: "Is the news clear and about one company?",
    how: "Gemini’s judgement. Vague wording, “sources say”, preliminary figures and mixed news score lower. Capped at 0.6 when there is no estimate to check earnings against.",
    range: "0.3–1",
  },
  {
    name: "Source trust",
    who: "Code",
    question: "How far has this kind of source been right before?",
    how: "Starts from a default per source (below) and moves after every closed trade from that source: up after gains, down after losses.",
    range: "0.2–1.5",
  },
  {
    name: "Freshness",
    who: "Code",
    question: "Is it still news?",
    how: "exp(−hours ÷ 6), counting market-open hours in full and closed-market hours at 10%, so results released after the close are still fresh at the next open. Older than 24 hours is never scored.",
    range: "0–1",
  },
  {
    name: "Room to move",
    who: "Code",
    question: "Has the price already jumped?",
    how: "Up to +2% since the previous close → 1.0, falling in a straight line to 0.3 at +8% or more.",
    range: "0.3–1",
  },
  {
    name: "Market confirmation",
    who: "Code",
    question: "Is the market reacting?",
    how: "Relative volume: trading so far vs the stock’s normal volume by that time of day. 1× or less → 0.5, rising to 1.0 at 3×. If the price moves more than 1% against the news → 0.3.",
    range: "0.3–1",
  },
  {
    name: "Market regime",
    who: "Code",
    question: "Is the whole market falling?",
    how: "SPY (a fund tracking the US market) down less than 0.5% on the day → 1.0; down 0.5–1.5% → 0.8; down more → 0.5.",
    range: "0.5–1",
  },
];

const TRUST_WHY: Record<string, string> = {
  sec_8k: "Straight from the company, legally required, permanent link",
  sec_form4: "Legal record of real purchases by insiders",
  press_release: "From the company, but worded as marketing",
  benzinga_article: "A second-hand report of the news",
  analyst: "An opinion, not a fact",
  rumor: "Not confirmed",
};

/** An illustrative example computed with the same functions the live system uses. */
function workedExample(threshold: number, maxEntry: number) {
  const s = earningsSurprise({
    epsActual: 0.42,
    epsEstimate: 0.31,
    revenueActual: 812e6,
    revenueEstimate: 770e6,
    guidanceRaised: true,
  });
  const f = {
    impact: STARTING_IMPACT.earnings * sizeFactor(null, 6e9),
    surprise: s?.surprise ?? 0,
    confidence: 0.95,
    sourceTrust: STARTING_TRUST.sec_8k,
    freshness: freshness(2.0),
    roomToMove: roomToMove(3.5, DEFAULT_TUNING.room_start_pct.value),
    marketConfirmation: marketConfirmation(2.2, null),
    marketRegime: marketRegime(-0.2),
    corroborationBonus: 0.1,
  };
  const score = combineScore(f);
  return { f, s, score, size: positionPct(score, threshold, maxEntry) };
}

const two = (v: number) => v.toFixed(2);

export default async function ScoringPage() {
  const [tuning, trust, impacts, rules] = await Promise.all([
    getTuning().catch(() => null),
    getTrust().catch(() => null),
    getImpacts().catch(() => null),
    getRules().catch(() => null),
  ]);
  const threshold = tuning?.threshold ?? DEFAULT_TUNING.threshold.value;
  const maxEntry = maxEntryPct(rules ?? DEFAULT_RULES);
  const ex = workedExample(threshold, maxEntry);
  const exRows: [string, number, string][] = [
    ["Impact", ex.f.impact, "earnings base 0.9 × size 1.0 (a $6B company)"],
    [
      "Surprise",
      ex.f.surprise,
      `blended beat ${ex.s?.blendedPct.toFixed(1)}% → capped at 1.0`,
    ],
    ["Confidence", ex.f.confidence, "clear, specific, official numbers"],
    ["Source trust", ex.f.sourceTrust, "SEC 8-K filing"],
    [
      "Freshness",
      ex.f.freshness,
      "released after the close; about 2 effective hours old",
    ],
    ["Room to move", ex.f.roomToMove, "already up 3.5% before the open"],
    [
      "Market confirmation",
      ex.f.marketConfirmation,
      "trading 2.2× its normal volume",
    ],
    ["Market regime", ex.f.marketRegime, "SPY down only 0.2%"],
  ];
  const exValue = Object.fromEntries(
    exRows.map(([k, v, why]) => [k, { v, why }]),
  );
  const cleared = ex.score >= threshold;

  return (
    <ExplainerLayout
      href="/scoring"
      kicker="How Tripwire works · Scoring"
      title="How a news story earns a trade"
      sub="Every story about a company gets a score. Eight factors, each between 0 and about 1, are multiplied together. Because they multiply, a story has to be strong on every count: big news that is stale, or that the price has already reacted to, scores low."
      sections={[
        { id: "formula", title: "The formula" },
        { id: "factors", title: "The 8 factors" },
        { id: "example", title: "Worked example" },
        { id: "impact", title: "Event impact" },
        { id: "trust", title: "Source trust" },
        { id: "why", title: "Why multiply" },
      ]}
    >
      <Card id="formula" title="The formula">
        <div className="ex-formula">
          <span style={{ fontFamily: "var(--mono)", fontWeight: 600 }}>
            score
          </span>
          <span className="tw-faint">=</span>
          {FACTORS.map((f, i) => (
            <span key={f.name} style={{ display: "contents" }}>
              {i > 0 && <span className="tw-faint">×</span>}
              <Chip style={{ background: "var(--surface)" }}>
                {f.name.toLowerCase()}
              </Chip>
            </span>
          ))}
          <span className="tw-faint">+</span>
          <Chip style={{ background: "var(--surface)" }}>
            0.1 if a second independent source reports it
          </Chip>
        </div>
        <div style={{ marginTop: 16 }}>
          <Kpis cols={3}>
            <Stat
              label="Trade line today"
              value={two(threshold)}
              note={`Starts at ${DEFAULT_TUNING.threshold.value}; learning may move it ${DEFAULT_TUNING.threshold.min}–${DEFAULT_TUNING.threshold.max}`}
            />
            <Stat
              label="Position size"
              value={`5% → ${maxEntry}%`}
              note="Of the portfolio, from a score at the line up to 0.8 or more"
            />
            <Stat
              label="Who decides"
              value="Mostly code"
              note="Code always sets 6 of the 8 factors. Gemini rates confidence, picks the event type, and judges surprise only when there are no numbers"
            />
          </Kpis>
        </div>
        <p className="tw-cs" style={{ marginTop: 14 }}>
          Because the factors are multiplied, one weak factor holds the whole
          score back. A trade needs a score at or above <b>{two(threshold)}</b>{" "}
          and must then pass every hard risk rule.
        </p>
      </Card>

      <Card
        id="factors"
        title="The 8 factors"
        subtitle="With the values from the worked example below (Acme Robotics, illustrative)"
      >
        <Table
          head={[
            "#",
            "Factor",
            "How it is decided",
            "Measured by",
            "Range",
            "Example",
          ]}
          minWidth={760}
          right={[5]}
        >
          {FACTORS.map((f, i) => (
            <tr key={f.name} style={{ verticalAlign: "top" }}>
              <td className="n tw-faint">{i + 1}</td>
              <th scope="row" style={{ minWidth: 150 }}>
                {f.name}
                <div
                  className="tw-cs"
                  style={{ fontWeight: 400, margin: "2px 0 0" }}
                >
                  {f.question}
                </div>
              </th>
              <td
                className="tw-mute"
                style={{ fontSize: 12.5, lineHeight: 1.45 }}
              >
                {f.how}
              </td>
              <td style={{ whiteSpace: "nowrap" }}>
                <Tag>{f.who}</Tag>
                {f.whoNote && (
                  <div
                    className="tw-faint"
                    style={{ fontSize: 11, marginTop: 4 }}
                  >
                    {f.whoNote}
                  </div>
                )}
              </td>
              <td className="n" style={{ whiteSpace: "nowrap" }}>
                {f.range}
              </td>
              <td className="r">
                <b className="n">×{two(exValue[f.name].v)}</b>
                <div
                  className="tw-faint"
                  style={{
                    fontSize: 11,
                    marginTop: 2,
                    maxWidth: 150,
                    marginLeft: "auto",
                  }}
                >
                  {exValue[f.name].why}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card
        id="example"
        title="Worked example"
        subtitle="An illustrative company, “Acme Robotics”, not a real trade. Computed by the same functions the live system uses."
      >
        <Row layout="1-1" style={{ gap: 16, alignItems: "start" }}>
          <div>
            <ol className="ex-steps">
              <li>
                <span className="ex-num">1</span>
                <div>
                  <b>A specific event</b>
                  <p className="tw-cs" style={{ margin: "2px 0 0" }}>
                    After Monday’s close, Acme files an 8-K: earnings of $0.42 a
                    share against $0.31 expected, revenue of $812M against
                    $770M, and a raised full-year forecast. Benzinga reports it
                    too.
                  </p>
                </div>
              </li>
              <li>
                <span className="ex-num">2</span>
                <div>
                  <b>Eight factors, multiplied</b>
                  <p className="tw-cs" style={{ margin: "2px 0 0" }}>
                    At 20:15 IST on Tuesday, code and Gemini set the eight
                    values (each one’s reason is in the factor table above). A
                    strong surprise and a trusted source push it up; room to
                    move holds it back a little. Benzinga confirming the filing
                    adds +0.10.
                  </p>
                </div>
              </li>
              <li>
                <span className="ex-num">3</span>
                <div>
                  <b>
                    Score {two(ex.score)} vs threshold {two(threshold)}
                  </b>
                  <p className="tw-cs" style={{ margin: "2px 0 0" }}>
                    {cleared
                      ? `It clears the line by ${two(ex.score - threshold)}; it still has to pass every hard risk rule.`
                      : `It misses the line by ${two(threshold - ex.score)}: no trade, saved as a rejected idea.`}
                  </p>
                </div>
              </li>
              <li>
                <span className="ex-num">4</span>
                <div>
                  <b>
                    {cleared
                      ? `Position ${ex.size.toFixed(1)}%`
                      : "No position"}
                  </b>
                  <p className="tw-cs" style={{ margin: "2px 0 0" }}>
                    {cleared
                      ? `Buy ${ex.size.toFixed(1)}% of the portfolio if the risk guard agrees: 5% at the line, rising to ${maxEntry}% at a score of 0.8.`
                      : "Nothing is bought; the idea is checked later against what the stock did."}
                  </p>
                </div>
              </li>
            </ol>
          </div>
          <div className="tw-pane">
            <ScoreStrip
              factors={exRows.map(([name, value]) => ({ name, value }))}
              bonus={ex.f.corroborationBonus}
              bonusNote="Benzinga confirms the filing"
              score={ex.score}
              threshold={threshold}
            />
          </div>
        </Row>
      </Card>

      <Card
        id="impact"
        title="Event impact"
        subtitle="Starting values set by design, replaced by the event study where at least 30 past events exist. Current is live."
      >
        <Table
          head={["Event type", "Start", "Current", "Action"]}
          right={[1, 2]}
        >
          {EVENT_TYPES.filter((e) => e !== "other").map((e) => (
            <tr key={e}>
              <th scope="row">{EVENT_LABELS[e]}</th>
              <td className="r n">{two(STARTING_IMPACT[e])}</td>
              <td className="r n">
                {impacts ? (
                  <b>{two(impacts[e])}</b>
                ) : (
                  <span className="tw-faint">—</span>
                )}
              </td>
              <td className="tw-mute" style={{ fontSize: 12.5 }}>
                {BUYABLE_EVENTS.includes(e)
                  ? e === "acquisition_target"
                    ? "Usually skipped: price jumps to the deal price at once"
                    : "Can be bought"
                  : e === "bad_news"
                    ? "Never bought; sold if held"
                    : e === "macro"
                      ? "Never bought: the brief needs company-specific news"
                      : "Not bought"}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card
        id="trust"
        title="Source trust"
        subtitle="Starts from these defaults and moves with each closed trade, between 0.2 and 1.5. Current is live."
      >
        <Table
          head={["Source", "Start", "Current", "Why it starts there"]}
          right={[1, 2]}
        >
          {SOURCE_KINDS.map((k) => (
            <tr key={k}>
              <th scope="row">{SOURCE_LABELS[k]}</th>
              <td className="r n">{two(STARTING_TRUST[k])}</td>
              <td className="r n">
                {trust ? (
                  <b>{two(trust[k])}</b>
                ) : (
                  <span className="tw-faint">—</span>
                )}
              </td>
              <td className="tw-mute" style={{ fontSize: 12.5 }}>
                {TRUST_WHY[k]}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card id="why" title="Why multiply instead of add?">
        <Row layout="3">
          <Box title="Every factor is a veto">
            A great story that is two days old, or that the price has already
            absorbed, should not trade. Multiplying makes any weak factor pull
            the score down.
          </Box>
          <Box title="Numbers over opinions">
            Wherever data can answer, code answers. The AI’s judgement is
            confined to the two questions only language can settle.
          </Box>
          <Box title="Fully checkable">
            All eight values are stored with every signal and shown with every
            trade, so anyone can recompute a score by hand.
          </Box>
        </Row>
      </Card>
    </ExplainerLayout>
  );
}
