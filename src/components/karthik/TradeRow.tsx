// One expandable row of the trade log: summary line, then the reason, the news, the facts and the score breakdown.

import { Icon } from "../icons";
import { Chip, Delta, Ext, money, Pane, SignedMoney, Tag } from "../ui";
import { FACTOR_ROWS, ScoreStrip } from "../viz";
import { EVENT_LABELS, SOURCE_LABELS, type EventType, type SourceKind } from "@/lib/config";
import { MISTAKE_LABELS, type MistakeType } from "@/lib/learning-rules";
import { fmtDay, fmtIST } from "@/lib/time";
import { EXIT_LABELS } from "@/lib/week";
import { Fact, noIst } from "./parts";

const ev = (e: string) => EVENT_LABELS[e as EventType] ?? e;
const src = (s: string) => SOURCE_LABELS[s as SourceKind] ?? s;
const n = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

export function TradeRow({
  t,
  openReturnPct,
  holdDay,
  maxHold,
  threshold,
  open = false,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped SQL row from tradeLog()
  t: Record<string, any>;
  /** live unrealised return for an open trade, from the broker */
  openReturnPct: number | null;
  holdDay: number | null;
  maxHold: number;
  threshold: number;
  open?: boolean;
}) {
  const isClosed = t.status === "closed";
  const score = n(t.score);
  const thr = n(t.threshold) ?? threshold;
  const ret = isClosed ? n(t.return_pct) : openReturnPct;
  const pct = n(t.position_pct);
  return (
    <details className="tw-tr" open={open}>
      <summary>
        <div className="a-tk">
          <b className="tw-tk">{t.ticker}</b>
          <span>{src(t.source_kind)}</span>
        </div>
        <div className="a-ev">{ev(t.event_type)}</div>
        <div className="a-tm">{t.entry_at ? noIst(fmtIST(t.entry_at)) : "Order pending"}</div>
        <div className="a-sc">
          <span className="tw-score">{score === null ? "—" : score.toFixed(2)}</span>
        </div>
        <div className="a-rt">
          {isClosed ? (
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                <Delta v={ret} />
                <span className="n" style={{ fontSize: 12 }}>
                  <SignedMoney v={n(t.pnl)} />
                </span>
              </div>
              <Chip>{EXIT_LABELS[t.exit_reason] ?? t.exit_reason ?? "Sold"}</Chip>
            </>
          ) : (
            <>
              {ret !== null && <Delta v={ret} />}
              <Chip>{t.status === "pending" ? "Order pending" : `Open · day ${holdDay ?? 1} of ${maxHold}`}</Chip>
            </>
          )}
        </div>
        <div className="a-ch">
          <Icon name="chev" size={18} />
        </div>
      </summary>
      <div className="tw-tx">
        <Pane>
          <p className="tw-ov">Why bought</p>
          <p style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.55, textWrap: "pretty" }}>{t.reason || <span className="tw-faint">No written reason recorded.</span>}</p>
          <div className="tw-news">
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <Tag>{src(t.source_kind)}</Tag>
              <span className="tw-mute" style={{ fontSize: 12 }}>
                Published {noIst(fmtIST(t.published_at))}
              </span>
            </div>
            <b>{t.headline}</b>
            <Ext href={t.url}>Read the news</Ext>
          </div>
          <div className="tw-facts">
            <Fact label="Bought">
              {n(t.qty) ?? "—"} sh · {n(t.entry_price) !== null ? money(Number(t.entry_price)) : "pending"}
            </Fact>
            <Fact label="Of portfolio">{pct !== null ? `${pct.toFixed(1)}%` : "—"}</Fact>
            <Fact label="Sold">
              {isClosed ? (
                `${money(n(t.exit_price))} · ${t.exit_at ? fmtDay(new Date(t.exit_at)) : "—"}`
              ) : (
                <span className="tw-mute" style={{ fontWeight: 500 }}>
                  Still open
                </span>
              )}
            </Fact>
            {isClosed && (
              <Fact label="vs S&P 500">
                <Delta v={n(t.extra_ret_vs_spy)} suffix=" pts" />
              </Fact>
            )}
            {isClosed && t.mistake_type && (
              <Fact label="Review">{t.mistake_type === "none" ? "No mistake" : (MISTAKE_LABELS[t.mistake_type as MistakeType] ?? t.mistake_type)}</Fact>
            )}
          </div>
          {!isClosed && (
            <p className="tw-cs tw-hm" style={{ marginTop: 12 }}>
              Sold price, time and return vs the S&amp;P 500 appear here once it is sold. A review label appears after the nightly review.
            </p>
          )}
        </Pane>
        <Pane>
          {score === null ? (
            <p className="tw-cs">No score recorded for this trade.</p>
          ) : (
            <ScoreStrip
              factors={FACTOR_ROWS.map(([k, name]) => ({ name, value: n(t[k]) }))}
              bonus={n(t.corroboration_bonus) ?? 0}
              score={score}
              threshold={thr}
              outcome={
                <>
                  Cleared the threshold by <b className="n">{(score - thr).toFixed(2)}</b>, passed every risk rule → bought{" "}
                  <b className="n">{pct !== null ? `${pct.toFixed(1)}%` : "—"}</b>
                </>
              }
            />
          )}
        </Pane>
      </div>
    </details>
  );
}
