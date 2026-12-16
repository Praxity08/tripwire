import Link from "next/link";
import { ExplainerLayout } from "@/components/Explainer";
import { describeParam, TUNE_LABEL } from "@/components/explainers2/params";
import { Slider } from "@/components/explainers2/Slider";
import { Card, Tag } from "@/components/ui";
import { DivergingBars, TrustShift } from "@/components/viz";
import {
  DEFAULT_TUNING,
  SOURCE_LABELS,
  STARTING_TRUST,
  type SourceKind,
  type TuningKey,
} from "@/lib/config";
import { learningState, tradeLog } from "@/lib/dashboard";
import { MISTAKE_LABELS, type MistakeType } from "@/lib/learning-rules";
import { fmtDay, fmtIST, toDateString } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Learning loop" };

// How each mistake is spotted (fixed rules in src/lib/learning-rules.ts → classifyTrade) and what it updates.
const MISTAKES: { k: MistakeType; spot: string; updates: string }[] = [
  {
    k: "market_dragged",
    spot: "The stock beat the market but lost money because the whole market fell.",
    updates: "Nothing: the news call was right",
  },
  {
    k: "wrong_read",
    spot: "The stock fell more than 3% vs SPY on the first day of “good” news.",
    updates: "A lesson for Gemini",
  },
  {
    k: "priced_in",
    spot: "The stock had already jumped before the buy, then fell back.",
    updates: "Where the room-to-move penalty starts",
  },
  {
    k: "bad_source",
    spot: "A losing trade, from a source whose trades lose on average.",
    updates: "Source trust",
  },
  {
    k: "weak_event",
    spot: "An event type keeps losing against the market in live trades.",
    updates: "That event type’s impact",
  },
  {
    k: "stopped_early",
    spot: "The stop-loss hit, then the stock recovered above the buy price within 3 days.",
    updates: "Stop-loss level",
  },
  {
    k: "sold_early",
    spot: "The take-profit hit, then the stock rose more than another 3%.",
    updates: "Take-profit level",
  },
  {
    k: "missed_opportunity",
    spot: "A rejected idea scoring just under the line (within 0.04 of it) beat the market by more than 3%.",
    updates: "Threshold",
  },
  {
    k: "loss_no_clear_cause",
    spot: "A loss that none of the rules above explains.",
    updates: "Nothing: logged and counted only",
  },
];

const SECTIONS = [
  { id: "loop", title: "Grade, label, adjust" },
  { id: "mistakes", title: "Mistake types" },
  { id: "tuning", title: "Tuning, with bounds" },
  { id: "guardrails", title: "Guardrails" },
  { id: "latest", title: "Latest changes" },
];

const pn = {
  fontFamily: "var(--mono)",
  fontSize: 11,
  color: "var(--brand)",
  fontWeight: 600,
} as const;

export default async function LearningPage() {
  const [ls, trades] = await Promise.all([
    learningState().catch(() => null),
    tradeLog().catch(() => []),
  ]);
  const tuning = ls?.tuning;
  const changes = ls?.changes ?? [];
  const lessons = (ls?.lessons ?? []).filter((l) => l.status === "active");
  const counts = new Map<string, number>(
    (ls?.mistakes ?? []).map((m) => [m.mistake_type as string, Number(m.n)]),
  );
  const closed = trades.filter((t) => t.status === "closed");
  const graded = closed.filter((t) => t.extra_ret_vs_spy !== null).slice(0, 4);
  const labelled = closed.filter(
    (t) => t.mistake_type && t.mistake_type !== "none",
  );
  const lastLabel = labelled[0];
  const lastChange = changes[0];
  const lastDesc = lastChange
    ? describeParam(lastChange.parameter, tuning)
    : null;
  const from = lastChange ? Number(lastChange.old_value) : NaN;
  const to = lastChange ? Number(lastChange.new_value) : NaN;
  const shiftable =
    lastDesc?.lo !== undefined && Number.isFinite(from) && Number.isFinite(to);
  const trust = (ls?.trust ?? []).map((t) => ({
    k: t.source_kind as SourceKind,
    v: Number(t.trust),
    n: Number(t.n_trades),
  }));
  const trustRows = trust.length
    ? trust
    : (Object.keys(STARTING_TRUST) as SourceKind[]).map((k) => ({
        k,
        v: STARTING_TRUST[k],
        n: 0,
      }));

  return (
    <ExplainerLayout
      href="/learning"
      kicker="How Tripwire works · Learning"
      title="It learns a little every night"
      sub="After the US close (03:15 IST), every finished trade and every idea it turned down is graded. Code decides what went wrong and what to change; Gemini writes the lessons in words. Nothing moves far, and nothing moves past its bounds."
      sections={SECTIONS}
    >
      <Card
        id="loop"
        title="Every night: grade, label, adjust"
        subtitle="03:15 IST, from closed trades and rejected ideas"
      >
        <div className="gla">
          <div>
            <span style={pn}>01 · GRADE</span>
            <span className="big">Grade</span>
            <p className="tw-cs" style={{ margin: 0 }}>
              Every closed trade is scored against the S&amp;P 500 over the same
              days. Every rejected idea: what the stock did over the next 1 and
              3 days.
            </p>
            {graded.length ? (
              <DivergingBars
                rows={graded.map((t) => ({
                  label: t.ticker,
                  value: Number(t.extra_ret_vs_spy),
                }))}
                unit=" pts"
              />
            ) : (
              <p className="tw-faint" style={{ margin: 0, fontSize: 12.5 }}>
                Waiting for the first closed trade.
              </p>
            )}
            <span style={{ alignSelf: "flex-start" }}>
              <Tag>Code</Tag>
            </span>
          </div>
          <div>
            <span style={pn}>02 · LABEL</span>
            <span className="big">Label</span>
            <p className="tw-cs" style={{ margin: 0 }}>
              Each losing or missed trade gets one plain mistake type from fixed
              rules, not opinion, so patterns can be counted.
            </p>
            {lastLabel ? (
              <div
                className="tw-pane"
                style={{
                  padding: "10px 12px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span>
                  <b className="tw-tk">{lastLabel.ticker}</b> ·{" "}
                  {MISTAKE_LABELS[lastLabel.mistake_type as MistakeType] ??
                    lastLabel.mistake_type}
                </span>
                <b className="n">{labelled.length}</b>
              </div>
            ) : (
              <p className="tw-faint" style={{ margin: 0, fontSize: 12.5 }}>
                No trades labelled yet.
              </p>
            )}
            <span style={{ alignSelf: "flex-start" }}>
              <Tag>Code</Tag>
            </span>
          </div>
          <div>
            <span style={pn}>03 · ADJUST</span>
            <span className="big">Adjust</span>
            <p className="tw-cs" style={{ margin: 0 }}>
              A few settings move one small, bounded step, logged with before
              and after values. Gemini writes up to 3 lessons. A change that
              hurts results is undone.
            </p>
            {lastChange && lastDesc ? (
              <>
                {shiftable && (
                  <TrustShift
                    from={from}
                    to={to}
                    lo={lastDesc.lo!}
                    hi={lastDesc.hi!}
                  />
                )}
                <span className="tw-cs" style={{ margin: 0 }}>
                  {lastDesc.name} {String(lastChange.old_value)} →{" "}
                  {String(lastChange.new_value)}
                  {lastChange.reverted_at ? " (later undone)" : ""}
                </span>
              </>
            ) : (
              <p className="tw-faint" style={{ margin: 0, fontSize: 12.5 }}>
                No adjustments yet.
              </p>
            )}
            <span style={{ display: "flex", gap: 6, alignSelf: "flex-start" }}>
              <span style={{ alignSelf: "flex-start" }}>
                <Tag>Code</Tag>
              </span>
              <Tag>AI</Tag>
            </span>
          </div>
        </div>
      </Card>

      <Card
        id="mistakes"
        title="Mistake types"
        subtitle="How each is spotted, what it changes, and how many trades it has labelled so far"
      >
        <div className="mist">
          {MISTAKES.map((m) => {
            const n = counts.get(m.k) ?? 0;
            return (
              <div key={m.k}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    gap: 8,
                  }}
                >
                  <b style={{ fontSize: 13.5 }}>{MISTAKE_LABELS[m.k]}</b>
                  <b
                    className="n"
                    style={{
                      fontSize: 18,
                      color: n ? undefined : "var(--ink-3)",
                    }}
                  >
                    {n}
                  </b>
                </div>
                <span className="tw-cs" style={{ margin: 0 }}>
                  {m.spot}
                </span>
                <span style={{ fontSize: 12, color: "var(--ink-2)" }}>
                  Updates:{" "}
                  <b style={{ color: "var(--ink)", fontWeight: 500 }}>
                    {m.updates}
                  </b>
                </span>
              </div>
            );
          })}
        </div>
        <p className="tw-cs" style={{ marginTop: 12 }}>
          Counts are live. A trade that made money for the reason given gets no
          label.
        </p>
      </Card>

      <Card
        id="tuning"
        title="Tuning, with bounds"
        subtitle="Live values. A setting Karthik fixes by email is locked, and learning stops adjusting it."
      >
        <div className="sld">
          <p className="tw-ov" style={{ margin: "0 0 -6px" }}>
            Settings
          </p>
          {(Object.keys(DEFAULT_TUNING) as TuningKey[]).map((k) => {
            const row = tuning?.[k];
            const d = DEFAULT_TUNING[k];
            const v = row?.value ?? d.value;
            const lo = row?.min ?? d.min;
            const hi = row?.max ?? d.max;
            const L = TUNE_LABEL[k];
            return (
              <Slider
                key={k}
                name={L.name}
                note={
                  row?.locked
                    ? "Locked by Karthik’s email"
                    : v === d.value
                      ? "At its starting value"
                      : `Started at ${d.value}${L.unit}`
                }
                lo={lo}
                hi={hi}
                value={v}
                start={d.value}
                loLabel={`${lo}${L.unit}`}
                hiLabel={`${hi}${L.unit}`}
                valueLabel={`${k === "stop_loss_pct" ? "−" : k === "take_profit_pct" ? "+" : ""}${v}${L.unit}`}
              />
            );
          })}
          <p className="tw-ov" style={{ margin: "8px 0 -6px" }}>
            Source trust, per kind of source
          </p>
          {trustRows.map((t) => (
            <Slider
              key={t.k}
              name={SOURCE_LABELS[t.k] ?? t.k}
              note={
                t.n
                  ? `${t.n} closed trade${t.n === 1 ? "" : "s"}`
                  : "No closed trades yet"
              }
              lo={0.2}
              hi={1.5}
              value={t.v}
              start={STARTING_TRUST[t.k]}
              loLabel="0.2"
              hiLabel="1.5"
              valueLabel={t.v.toFixed(2)}
            />
          ))}
        </div>
        <ul
          className="tw-cs"
          style={{
            margin: "22px 0 0",
            paddingLeft: 18,
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          {(Object.keys(DEFAULT_TUNING) as TuningKey[]).map((k) => (
            <li key={k}>
              <b style={{ color: "var(--ink)", fontWeight: 600 }}>
                {TUNE_LABEL[k].name}:
              </b>{" "}
              {TUNE_LABEL[k].rule}
            </li>
          ))}
        </ul>
        <p className="tw-cs" style={{ marginTop: 12 }}>
          Each setting moves at most one small step a night and never past its
          bounds; once a value has moved, a thin tick marks where it started.
          Source trust moves after every closed trade (0.2–1.5). Each event
          type’s impact is also updated, blending live results into the event
          study at most ±0.1 a day; see the{" "}
          <Link className="tw-ext" href="/scoring">
            scoring rubric
          </Link>{" "}
          for current values.
        </p>
      </Card>

      <Card
        id="guardrails"
        title="Guardrails on learning"
        subtitle="What keeps a few lucky or unlucky trades from swinging the system"
      >
        <div className="tw-g c-1-1" style={{ gap: 10 }}>
          {[
            [
              "Never touches hard limits",
              "The 10% cap, cash rules, the 3-day limit, the daily loss limit and the event-day rules can’t be changed by learning.",
            ],
            [
              "Evidence first",
              "Each change needs a minimum number of trades and moves one step a day at most.",
            ],
            [
              "Lessons expire",
              "Gemini’s lessons last 3 trading days unless new trades support them, and only affect its own judgements.",
            ],
            [
              "Small sample, small steps",
              "The pilot makes about 20–30 trades. Single results are mostly noise, so it fixes clear, repeated mistakes only.",
            ],
          ].map(([a, b]) => (
            <div
              key={a}
              style={{
                borderRadius: 16,
                background: "var(--surface-2)",
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <b style={{ fontSize: 13.5 }}>{a}</b>
              <span className="tw-cs" style={{ margin: 0 }}>
                {b}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <Card
        id="latest"
        title="Latest changes and lessons"
        subtitle="Shown in full, with the trades behind each, on the Investment head dashboard and in the next daily email"
      >
        <div className="tw-g c-1-1" style={{ gap: 12 }}>
          <div className="tw-pane">
            <p className="tw-ov">
              Latest change
              {changes.length > 1 ? ` · ${changes.length} logged` : ""}
            </p>
            {lastChange && lastDesc ? (
              <>
                <b style={{ display: "block", marginTop: 6 }}>
                  {lastDesc.name}
                </b>
                <div
                  className="n"
                  style={{ fontSize: 22, fontWeight: 600, margin: "4px 0" }}
                >
                  {String(lastChange.old_value)} →{" "}
                  {String(lastChange.new_value)}
                </div>
                <span className="tw-cs" style={{ margin: 0 }}>
                  {lastChange.reason} ·{" "}
                  {fmtDay(toDateString(lastChange.review_date))}
                  {lastChange.reverted_at
                    ? ` · undone ${fmtIST(lastChange.reverted_at)}`
                    : ""}
                </span>
              </>
            ) : (
              <p className="tw-cs" style={{ margin: "6px 0 0" }}>
                None yet. The first review runs after the first trading day
                closes.
              </p>
            )}
          </div>
          <div className="tw-pane">
            <p className="tw-ov">
              Lesson for the AI
              {lessons.length > 1 ? ` · ${lessons.length} active` : ""}
            </p>
            {lessons[0] ? (
              <>
                <p
                  style={{
                    margin: "6px 0 0",
                    fontSize: 13.5,
                    lineHeight: 1.55,
                  }}
                >
                  “{lessons[0].text}”
                </p>
                <span className="tw-cs" style={{ margin: 0 }}>
                  Active until {fmtDay(toDateString(lessons[0].expires_on))}
                  {lessons[0].evidence_trade_ids?.length
                    ? ` · from trades #${lessons[0].evidence_trade_ids.join(", #")}`
                    : ""}
                </span>
              </>
            ) : (
              <p className="tw-cs" style={{ margin: "6px 0 0" }}>
                None yet. Lessons are written after trades close.
              </p>
            )}
          </div>
        </div>
      </Card>
    </ExplainerLayout>
  );
}
