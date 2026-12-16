// Overview: every trade so far, and how each is doing. Holdings use live broker prices; sold trades show their final result.

import Link from "next/link";
import { Icon } from "./icons";
import { Delta, Empty, Ext, money, SignedMoney } from "./ui";
import { EVENT_LABELS, type EventType } from "@/lib/config";
import type { Position } from "@/lib/alpaca";
import { fmtIST } from "@/lib/time";
import { EXIT_LABELS, type PilotWeekInfo } from "@/lib/week";

const n = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export interface TradeView {
  id: string;
  ticker: string;
  company: string | null;
  event: string;
  url: string | null;
  boughtAt: string | null;
  qty: number | null;
  sizePct: number | null;
  entry: number | null;
  now: number | null;
  returnPct: number | null;
  pnl: number | null;
  state: "holding" | "sold" | "pending";
  status: string;
}

export function tradeViews(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped SQL rows from tradeLog()
  trades: Record<string, any>[],
  positions: Position[],
  week: PilotWeekInfo | null,
  maxHold: number,
): TradeView[] {
  return trades.map((t) => {
    const sold = t.status === "closed";
    const pos = sold ? undefined : positions.find((p) => p.symbol === t.ticker);
    const qty = n(pos?.qty) ?? n(t.qty);
    const entry = n(pos?.avg_entry_price) ?? n(t.entry_price);
    const now = sold ? n(t.exit_price) : n(pos?.current_price);
    let returnPct = sold ? n(t.return_pct) : pos ? n(pos.unrealized_plpc) : null;
    if (!sold && returnPct !== null) returnPct *= 100;
    const pnl = sold ? n(t.pnl) : now !== null && entry !== null && qty !== null ? (now - entry) * qty : null;
    const pending = !sold && !t.entry_at;
    let status: string;
    if (sold) status = EXIT_LABELS[t.exit_reason] ?? "Sold";
    else if (pending) status = "Order pending";
    else {
      const h = week && t.entry_day ? week.holding(String(t.entry_day), maxHold) : null;
      status = !h
        ? "Holding"
        : h.day > maxHold
          ? `Past its ${maxHold}-day limit${h.sellBy ? ` (${h.sellBy})` : ""}`
          : `Day ${h.day} of ${maxHold}${h.sellBy ? ` · sell by ${h.sellBy}` : ""}`;
    }
    return {
      id: String(t.id),
      ticker: String(t.ticker),
      company: t.company ?? null,
      event: EVENT_LABELS[t.event_type as EventType] ?? String(t.event_type ?? ""),
      url: t.url ?? null,
      boughtAt: t.entry_at ? fmtIST(t.entry_at).replace(/\s*IST$/, "") : null,
      qty,
      sizePct: n(t.position_pct),
      entry,
      now,
      returnPct,
      pnl,
      state: sold ? "sold" : pending ? "pending" : "holding",
      status,
    };
  });
}

export function AllTrades({ rows }: { rows: TradeView[] }) {
  if (rows.length === 0)
    return (
      <Empty title="No trades yet" icon="news">
        Every trade appears here as soon as it is bought, with its live gain or loss until it is sold.
      </Empty>
    );
  const holding = rows.filter((r) => r.state !== "sold");
  const sold = rows.filter((r) => r.state === "sold");
  const sum = (rs: TradeView[]) => (rs.some((r) => r.pnl !== null) ? rs.reduce((s, r) => s + (r.pnl ?? 0), 0) : null);
  const openPnl = sum(holding);
  const realised = sum(sold);
  return (
    <>
      <div className="at-sum">
        <div>
          <span className="tw-lbl">Holding now</span>
          <b>{holding.length}</b>
          <span className="tw-cs">
            Unrealised <SignedMoney v={openPnl} />
          </span>
        </div>
        <div>
          <span className="tw-lbl">Sold</span>
          <b>{sold.length}</b>
          <span className="tw-cs">
            Realised <SignedMoney v={realised} />
          </span>
        </div>
        <div>
          <span className="tw-lbl">All trades</span>
          <b>{rows.length}</b>
          <span className="tw-cs">
            Total <SignedMoney v={openPnl === null && realised === null ? null : (openPnl ?? 0) + (realised ?? 0)} />
          </span>
        </div>
      </div>
      <div className="tw-scroll">
        <table className="tw-t" style={{ minWidth: 900 }}>
          <caption className="sr-only">Every trade, with live prices for holdings and final results for sold trades</caption>
          <thead>
            <tr>
              <th scope="col">Stock</th>
              <th scope="col">Why it was bought</th>
              <th scope="col">Bought (IST)</th>
              <th scope="col" className="r">
                Size
              </th>
              <th scope="col" className="r">
                Buy price
              </th>
              <th scope="col" className="r">
                Now / sold at
              </th>
              <th scope="col" className="r">
                Return
              </th>
              <th scope="col" className="r">
                Gain / loss
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  <b className="tw-tk">{r.ticker}</b>
                  {r.company && <span className="at-co">{r.company}</span>}
                </th>
                <td>{r.url ? <Ext href={r.url}>{r.event}</Ext> : r.event}</td>
                <td className="n" style={{ whiteSpace: "nowrap" }}>{r.boughtAt ?? "—"}</td>
                <td className="r">
                  {r.qty !== null ? r.qty.toLocaleString("en-US") : "—"}
                  {r.sizePct !== null && <span className="at-co">{r.sizePct.toFixed(1)}% of fund</span>}
                </td>
                <td className="r">{r.entry !== null ? money(r.entry) : "—"}</td>
                <td className="r">{r.now !== null ? money(r.now) : "—"}</td>
                <td className="r">
                  <Delta v={r.returnPct} />
                </td>
                <td className="r">
                  <SignedMoney v={r.pnl} />
                </td>
                <td>
                  <span className={`at-st ${r.state}`}>
                    {r.state === "holding" && <span className="tw-dot" aria-hidden="true" />}
                    {r.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Link href="/karthik#trades" className="at-more">
        The reason, the news and the score behind each trade
        <Icon name="arrow" size={16} sw={2} />
      </Link>
    </>
  );
}
