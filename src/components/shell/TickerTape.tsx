// Live ticker under the top bar: portfolio, S&P, open holdings, recent sales, the signal funnel, cash, rules.
// Server component; every value comes from the same loaders as the pages.

import { funnel, overview, rulesAndInbox, tradeLog } from "@/lib/dashboard";

type Item = { k: string; v: string; cls?: "up" | "down" };

const arrow = (v: number, dp = 2) => `${v >= 0 ? "▲" : "▼"}${Math.abs(v).toFixed(dp)}%`;
const dir = (v: number): "up" | "down" => (v >= 0 ? "up" : "down");

export async function tickerItems(): Promise<Item[]> {
  const [o, trades, f, ri] = await Promise.all([
    overview().catch(() => null),
    tradeLog().catch(() => []),
    funnel().catch(() => null),
    rulesAndInbox().catch(() => null),
  ]);
  const items: Item[] = [];
  if (o?.returnPct != null) items.push({ k: "PORTFOLIO", v: arrow(o.returnPct), cls: dir(o.returnPct) });
  else items.push({ k: "PORTFOLIO", v: "—" });
  if (o?.spyReturnPct != null) items.push({ k: "S&P 500", v: arrow(o.spyReturnPct), cls: dir(o.spyReturnPct) });
  for (const p of o?.positions ?? []) {
    const r = Number(p.unrealized_plpc) * 100;
    items.push({ k: p.symbol, v: arrow(r), cls: dir(r) });
  }
  for (const t of trades.filter((t) => t.status === "closed").slice(0, 4)) {
    const r = Number(t.return_pct);
    items.push({ k: `${t.ticker} · sold`, v: arrow(r, 1), cls: dir(r) });
  }
  if (f) items.push({ k: "SIGNALS 24H", v: `${f.signals} → ${f.bought} bought` });
  if (o?.cash != null && o.equity) items.push({ k: "CASH", v: `${((o.cash / o.equity) * 100).toFixed(1)}%` });
  if (ri?.versions?.[0]) items.push({ k: "RULES", v: `v${ri.versions[0].id}` });
  items.push({ k: "PAPER ACCOUNT", v: "no real money" });
  return items;
}

export async function TickerTape() {
  const items = await tickerItems();
  // Repeat short lists so one copy is wider than the screen, then render it twice for a seamless loop.
  const base = items.length < 8 ? [...items, ...items] : items;
  const one = base.map((it, i) => (
    <span key={i}>
      {it.k} <b className={it.cls}>{it.v}</b>
    </span>
  ));
  return (
    <div className="tw-tape theme-fade" aria-label="Live ticker: holdings and results">
      <div className="trk">
        {one}
        <span aria-hidden="true" style={{ display: "contents" }}>
          {base.map((it, i) => (
            <span key={`b${i}`}>
              {it.k} <b className={it.cls}>{it.v}</b>
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}
