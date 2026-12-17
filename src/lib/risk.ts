// Risk guard: plain code, no AI. It can block or shrink an order, never force one.
// ARCHITECTURE.md section 5.

import type { EventType, Rules, Tuning } from "./config";
import { positionPct } from "./scoring";

export interface EntryContext {
  rules: Rules;
  tuning: Tuning;
  ticker: string;
  sector: string | null;
  eventType: EventType;
  score: number;
  price: number;
  avgVolume: number | null; // consolidated-equivalent shares/day
  newsUrl: string | null;
  reason: string | null;
  equity: number;
  cash: number;
  pendingBuyNotional: number;
  heldTickers: Set<string>; // open positions and pending buys
  openPositionCount: number;
  newPositionsToday: number;
  dayPnlPct: number; // today's portfolio change in %
  isMarketOpen: boolean;
  isLastPilotDay: boolean;
  /** trades bought so far in the pilot (pending, open or closed) */
  pilotTradeCount: number;
  minutesToClose: number | null;
  isMacroDay: boolean;
  inMacroBlackout: boolean;
}

export type EntryDecision =
  | { ok: true; qty: number; pct: number; notional: number; stopPrice: number; targetPrice: number; notes: string[] }
  | { ok: false; rule: string; reason: string };

const r2 = (v: number) => Math.round(v * 100) / 100;

/** On the pilot's last day, catch-up buys stop this many minutes before the close (the forced sale is 45 minutes before it). */
export const LAST_DAY_BUY_CUTOFF_MIN = 150;

export function maxEntryPct(rules: Rules): number {
  return Math.max(0, rules.max_position_pct - rules.entry_buffer_pct);
}

/** Why Karthik's current rules exclude this stock (by ticker or by sector), or null if they don't. */
export function exclusionOf(ticker: string, sector: string | null, rules: Pick<Rules, "excluded_tickers" | "excluded_sectors">): string | null {
  if (rules.excluded_tickers.map((t) => t.toUpperCase()).includes(ticker.toUpperCase())) return `${ticker} is excluded by the current rules`;
  if (sector && rules.excluded_sectors.some((s) => s.trim() && sector.toLowerCase().includes(s.trim().toLowerCase())))
    return `Sector "${sector}" is excluded by the current rules`;
  return null;
}

export function checkEntry(c: EntryContext): EntryDecision {
  const { rules, tuning } = c;
  const no = (rule: string, reason: string): EntryDecision => ({ ok: false, rule, reason });
  const notes: string[] = [];

  if (!c.isMarketOpen) return no("hours", "Market is closed (regular hours only)");
  if (c.isLastPilotDay) {
    // Last day: everything is sold before the close. Buy only to reach the pilot's trade target, and only early enough
    // that the position is held for well over an hour before the forced sale.
    if (c.pilotTradeCount >= rules.min_trades_target)
      return no("rule 3", `Last day of the pilot: ${c.pilotTradeCount} trades already meet the target of ${rules.min_trades_target}`);
    if (c.minutesToClose === null || c.minutesToClose <= LAST_DAY_BUY_CUTOFF_MIN)
      return no("rule 3", "Last day of the pilot: too close to the end-of-pilot sale for a new buy");
    notes.push(`Last-day catch-up buy (${c.pilotTradeCount + 1} of ${rules.min_trades_target}); sold at the end of the pilot`);
  }
  if (!c.newsUrl || !c.reason) return no("rule 4", "No news link or written reason");
  const excluded = exclusionOf(c.ticker, c.sector, rules);
  if (excluded) return no("karthik", excluded);
  if (rules.allowed_event_types && !rules.allowed_event_types.includes(c.eventType))
    return no("karthik", `Event type ${c.eventType} is not allowed by the current rules`);
  if (c.score < tuning.threshold)
    return no("rule 5", `Score ${c.score.toFixed(2)} is below the threshold ${tuning.threshold.toFixed(2)}`);
  if (!(c.price >= rules.min_price)) return no("rule 6", `Price $${c.price.toFixed(2)} is under $${rules.min_price}`);
  if (c.avgVolume === null) return no("rule 6", "Average volume unknown");
  if (c.avgVolume < rules.min_avg_volume)
    return no("rule 6", `Average volume ${Math.round(c.avgVolume).toLocaleString()} is under ${rules.min_avg_volume.toLocaleString()}`);
  if (c.heldTickers.has(c.ticker)) return no("rule 7", `${c.ticker} is already held`);
  if (c.openPositionCount >= rules.max_open_positions)
    return no("limits", `Already at ${rules.max_open_positions} open positions`);
  if (c.newPositionsToday >= rules.max_new_positions_per_day)
    return no("limits", `Already opened ${rules.max_new_positions_per_day} positions today`);
  if (c.dayPnlPct <= -rules.daily_loss_kill_pct)
    return no("rule 9", `Kill switch: portfolio down ${c.dayPnlPct.toFixed(2)}% today`);
  if (c.inMacroBlackout) return no("rule 10", "Blackout around a major economic release");

  let pct = positionPct(c.score, tuning.threshold, maxEntryPct(rules));
  if (c.isMacroDay && pct > rules.macro_day_max_pct) {
    pct = rules.macro_day_max_pct;
    notes.push(`Capped at ${rules.macro_day_max_pct}% on a major-announcement day`);
  }
  if (pct <= 0) return no("rule 1", "Position size works out to zero");

  const spendable = c.cash - c.pendingBuyNotional - (c.equity * rules.cash_buffer_pct) / 100;
  let notional = (c.equity * pct) / 100;
  if (notional > spendable) {
    notional = Math.max(0, spendable);
    notes.push("Shrunk to fit available cash (rule 2)");
  }
  const qty = Math.floor(notional / c.price);
  if (qty < 1) return no("rule 2", "Not enough cash above the 5% buffer");

  const finalNotional = qty * c.price;
  const finalPct = (finalNotional / c.equity) * 100;
  if (finalPct > rules.max_position_pct) return no("rule 1", "Would exceed the per-stock cap");

  return {
    ok: true,
    qty,
    pct: r2(finalPct),
    notional: r2(finalNotional),
    stopPrice: r2(c.price * (1 - tuning.stop_loss_pct / 100)),
    targetPrice: r2(c.price * (1 + tuning.take_profit_pct / 100)),
    notes,
  };
}

/** Shares to sell so a position that drifted above the cap returns under it. 0 if no trim needed. */
export function trimQty(marketValue: number, qty: number, price: number, equity: number, rules: Rules): number {
  const pct = (marketValue / equity) * 100;
  if (pct <= rules.max_position_pct - 0.5) return 0;
  const targetValue = (equity * maxEntryPct(rules)) / 100;
  const sell = Math.ceil((marketValue - targetValue) / price);
  return Math.min(qty, Math.max(0, sell));
}
