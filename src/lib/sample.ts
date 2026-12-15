// Sample mode, for showing the dashboard filled in on a local machine.
// On only when TRIPWIRE_SAMPLE=1, which is never set on Vercel. In sample mode the broker's account
// and positions are worked out from the (sample) database instead of Alpaca, and every broker write
// is refused, so a sample server can never place or cancel an order.

import { sql } from "./db";
import { env } from "./env";
import type { Account, Position } from "./alpaca";

export const sampleMode = () => process.env.TRIPWIRE_SAMPLE === "1";

export function refuseInSampleMode(what: string): void {
  if (sampleMode()) throw new Error(`Sample mode: ${what} is disabled`);
}

async function samplePrices(): Promise<Record<string, number>> {
  const r = await sql`SELECT value FROM settings WHERE key = 'sample_prices'`;
  try {
    return r[0] ? (JSON.parse(r[0].value as string) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export async function samplePositions(): Promise<Position[]> {
  const [rows, prices] = await Promise.all([
    sql`SELECT ticker, qty, entry_price FROM trades WHERE status = 'open' ORDER BY entry_at`,
    samplePrices(),
  ]);
  return rows.map((r) => {
    const entry = Number(r.entry_price);
    const now = prices[r.ticker as string] ?? entry;
    const qty = Number(r.qty);
    return {
      symbol: r.ticker as string,
      qty: String(qty),
      avg_entry_price: entry.toFixed(2),
      current_price: now.toFixed(2),
      market_value: (qty * now).toFixed(2),
      lastday_price: now.toFixed(2),
      unrealized_plpc: String((now - entry) / entry),
    };
  });
}

export async function sampleAccount(): Promise<Account> {
  const [last, prev, positions] = await Promise.all([
    sql`SELECT equity FROM equity_points ORDER BY at DESC LIMIT 1`,
    sql`SELECT equity FROM daily_snapshots ORDER BY trading_day DESC OFFSET 1 LIMIT 1`,
    samplePositions(),
  ]);
  const equity = last[0] ? Number(last[0].equity) : env.startingCapital();
  const invested = positions.reduce((s, p) => s + Number(p.market_value), 0);
  const cash = equity - invested;
  return {
    equity: equity.toFixed(2),
    cash: cash.toFixed(2),
    last_equity: (prev[0] ? Number(prev[0].equity) : equity).toFixed(2),
    buying_power: cash.toFixed(2),
    status: "ACTIVE",
  };
}
