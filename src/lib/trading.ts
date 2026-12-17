// Order handling: entries through the risk guard, fill syncing, exits.

import { alpaca, type Order } from "./alpaca";
import { sql } from "./db";
import { env } from "./env";
import { dayInfo, holdingDay, macroStatus, quotes, avgVolumes, type DayInfo } from "./market";
import { checkEntry, exclusionOf, trimQty } from "./risk";
import {
  combineScore,
  effectiveHoursSince,
  freshness,
  marketConfirmation,
  marketRegime,
  roomToMove,
} from "./scoring";
import { relativeVolume } from "./market";
import { sectorOf } from "./signals";
import { getRules, getTuning } from "./state";
import type { EventType } from "./config";

const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function flatten(orders: Order[]): Order[] {
  return orders.flatMap((o) => [o, ...(o.legs ?? [])]);
}

// ------------------------------------------------------------------ sync

/** Brings the trades table in line with Alpaca: fills, cancellations, bracket exits. */
export async function syncTrades(): Promise<{ opened: number; closed: number; cancelled: number }> {
  let opened = 0;
  let closed = 0;
  let cancelled = 0;
  const rows = await sql`SELECT * FROM trades WHERE status IN ('pending', 'open')`;
  if (!rows.length) return { opened, closed, cancelled };
  const positions = await alpaca.positions();
  const held = new Map(positions.map((p) => [p.symbol, p]));
  const spy = (await quotes(["SPY"])).SPY?.price ?? null;

  for (const t of rows) {
    let entry: Order | null = null;
    try {
      entry = await alpaca.orderByClientId(t.client_order_id);
    } catch {
      entry = null;
    }
    if (t.status === "pending") {
      if (!entry) continue;
      if (entry.status === "filled" || Number(entry.filled_qty) > 0) {
        const fill = Number(entry.filled_avg_price);
        await sql`UPDATE trades SET status = 'open', entry_price = ${fill}, entry_at = ${entry.filled_at ?? new Date().toISOString()},
                  qty = ${Math.round(Number(entry.filled_qty))}, spy_entry = COALESCE(spy_entry, ${spy}) WHERE id = ${t.id}`;
        t.status = "open";
        t.entry_price = fill;
        t.qty = Number(entry.filled_qty);
        opened++;
      } else if (["canceled", "expired", "rejected", "done_for_day"].includes(entry.status)) {
        await sql`UPDATE trades SET status = 'cancelled', exit_reason = ${`entry ${entry.status}`} WHERE id = ${t.id}`;
        await sql`UPDATE signals SET status = 'rejected', rejected_reason = ${`Order ${entry.status} by broker`} WHERE id = ${t.signal_id}`;
        cancelled++;
        continue;
      } else {
        continue;
      }
    }

    // Open trade: still held?
    const pos = held.get(t.ticker);
    const heldQty = pos ? Number(pos.qty) : 0;
    if (heldQty > 0) continue;

    // Position gone: find the order that closed it.
    const all = entry ? flatten([entry]) : [];
    let exitOrder: Order | null = null;
    let reason: string = t.exit_reason ?? "";
    if (t.exit_order_id) {
      try {
        exitOrder = await alpaca.order(t.exit_order_id);
      } catch {
        exitOrder = null;
      }
    }
    if (!exitOrder || exitOrder.status !== "filled") {
      const leg = all.find((o) => o.side === "sell" && o.status === "filled");
      if (leg) {
        exitOrder = leg;
        reason = leg.type === "limit" ? "take_profit" : "stop_loss";
      }
    }
    if (!exitOrder || !exitOrder.filled_avg_price) {
      // Closed some other way (e.g. a trim's OCO); look for any recent filled sell for the symbol.
      const recent = flatten(await alpaca.orders("closed", new Date(Date.now() - 4 * 86400_000).toISOString()));
      const sell = recent.find((o) => o.symbol === t.ticker && o.side === "sell" && o.status === "filled");
      if (!sell) continue;
      exitOrder = sell;
      if (!reason) reason = sell.type === "limit" ? "take_profit" : sell.type === "stop" ? "stop_loss" : "time_limit";
    }
    const exitPrice = Number(exitOrder.filled_avg_price);
    const entryPrice = Number(t.entry_price);
    const qty = Number(t.qty);
    const ret = ((exitPrice - entryPrice) / entryPrice) * 100;
    const spyEntry = t.spy_entry ? Number(t.spy_entry) : null;
    const spyRet = spyEntry && spy ? ((spy - spyEntry) / spyEntry) * 100 : 0;
    await sql`UPDATE trades SET status = 'closed', exit_price = ${exitPrice}, exit_at = ${exitOrder.filled_at ?? new Date().toISOString()},
              exit_order_id = ${exitOrder.id}, exit_reason = ${reason || "time_limit"}, pnl = ${r2((exitPrice - entryPrice) * qty)},
              return_pct = ${r4(ret)}, spy_exit = ${spy}, extra_ret_vs_spy = ${r4(ret - spyRet)} WHERE id = ${t.id}`;
    closed++;
  }
  return { opened, closed, cancelled };
}

// ------------------------------------------------------------------ account helpers

export async function accountState() {
  const a = await alpaca.account();
  const equity = Number(a.equity);
  const lastEquity = Number(a.last_equity) || equity;
  return { equity, cash: Number(a.cash), lastEquity, dayPnlPct: lastEquity ? ((equity - lastEquity) / lastEquity) * 100 : 0 };
}

async function pendingBuyNotional(): Promise<number> {
  const open = await alpaca.orders("open");
  return open
    .filter((o) => o.side === "buy" && o.status !== "filled")
    .reduce((s, o) => s + (Number(o.qty) - Number(o.filled_qty)) * (Number(o.limit_price) || 0), 0);
}

// ------------------------------------------------------------------ entries

/**
 * Re-checks shortlisted signals against fresh prices and the risk guard, then buys the best ones.
 * Signals expire after 1 trading session.
 */
export async function enterShortlisted(): Promise<{ bought: string[]; rejected: number; skipped: string }> {
  const now = new Date();
  const day = await dayInfo(now);
  const bought: string[] = [];
  let rejected = 0;
  if (!day.isOpen) return { bought, rejected, skipped: "market closed" };
  if (!day.inPilot) return { bought, rejected, skipped: "outside pilot window" };
  if (day.minutesSinceOpen !== null && day.minutesSinceOpen < 10) return { bought, rejected, skipped: "waiting for opening volatility to settle" };
  if (day.minutesToClose !== null && day.minutesToClose < 60) return { bought, rejected, skipped: "no new buys in the last hour" };

  const cutoff = day.previousSession?.close ?? new Date(now.getTime() - 24 * 3600_000);
  await sql`UPDATE signals SET status = 'expired', rejected_reason = 'Not bought within one session' WHERE status = 'shortlisted' AND created_at < ${cutoff.toISOString()}`;
  const cands = await sql`SELECT s.*, n.published_at, n.url FROM signals s JOIN news_items n ON n.id = s.news_id
                          WHERE s.status = 'shortlisted' ORDER BY s.score DESC LIMIT 20`;
  if (!cands.length) return { bought, rejected, skipped: "no shortlisted signals" };

  const [rules, tuning, acct, positions, pending, macro] = await Promise.all([
    getRules(),
    getTuning(),
    accountState(),
    alpaca.positions(),
    pendingBuyNotional(),
    macroStatus(now, await getRules()),
  ]);
  const openTrades = await sql`SELECT ticker FROM trades WHERE status IN ('pending', 'open')`;
  const heldTickers = new Set<string>([...positions.map((p) => p.symbol), ...openTrades.map((t) => t.ticker)]);
  const todayCount = await sql`SELECT count(*)::int AS n FROM trades WHERE entry_trading_day = ${day.today} AND status <> 'cancelled'`;
  let newToday = todayCount[0].n as number;
  const pilotCount = await sql`SELECT count(*)::int AS n FROM trades WHERE entry_trading_day >= ${env.pilotStart()} AND status <> 'cancelled'`;
  let pilotTrades = pilotCount[0].n as number;
  let cash = acct.cash;
  const pendingNotional = pending;
  const tickers = cands.map((c) => c.ticker);
  const [q, vols] = await Promise.all([quotes([...tickers, "SPY"]), avgVolumes(tickers)]);
  const spy = q.SPY;

  for (const c of cands) {
    const quote = q[c.ticker];
    const price = quote?.price;
    if (!price) {
      await reject(c.id, "No live price");
      rejected++;
      continue;
    }
    // Refresh the market-dependent factors with current data.
    const move = quote.changePct;
    const rvol = relativeVolume(quote.dayVolumeFeed, vols[c.ticker]?.feed ?? null, day.minutesSinceOpen);
    const fresh = freshness(effectiveHoursSince(new Date(c.published_at), now, day.all));
    const room = roomToMove(move, tuning.room_start_pct);
    const confirm = marketConfirmation(rvol, move === null ? null : Math.max(0, -move));
    const regime = marketRegime(spy?.changePct ?? null);
    const score = combineScore({
      impact: Number(c.impact),
      surprise: Number(c.surprise),
      confidence: Number(c.confidence),
      sourceTrust: Number(c.source_trust),
      freshness: fresh,
      roomToMove: room,
      marketConfirmation: confirm,
      marketRegime: regime,
      corroborationBonus: Number(c.corroboration_bonus),
    });
    const decision = checkEntry({
      rules,
      tuning,
      ticker: c.ticker,
      sector: await sectorOf(c.ticker),
      eventType: c.event_type as EventType,
      score,
      price,
      avgVolume: vols[c.ticker]?.consolidated ?? null,
      newsUrl: c.url,
      reason: c.reason,
      equity: acct.equity,
      cash,
      pendingBuyNotional: pendingNotional,
      heldTickers,
      openPositionCount: heldTickers.size,
      newPositionsToday: newToday,
      dayPnlPct: acct.dayPnlPct,
      isMarketOpen: day.isOpen,
      isLastPilotDay: day.isLastPilotDay,
      pilotTradeCount: pilotTrades,
      minutesToClose: day.minutesToClose,
      isMacroDay: macro.isMacroDay,
      inMacroBlackout: macro.inBlackout,
    });
    await sql`UPDATE signals SET freshness = ${fresh}, room_to_move = ${room}, market_confirmation = ${confirm}, market_regime = ${regime},
              score = ${score}, threshold = ${tuning.threshold}, move_pct = ${move}, price_at_signal = ${price},
              spy_at_signal = ${spy?.price ?? null} WHERE id = ${c.id}`;
    if (!decision.ok) {
      // Blocks that may clear later (blackout, cash, limits) leave the signal shortlisted for the next cycle.
      const transient = ["rule 10", "limits", "rule 2", "rule 9"].includes(decision.rule);
      if (!transient) {
        await reject(c.id, `${decision.reason} (${decision.rule})`);
        rejected++;
      }
      continue;
    }
    if (env.dryRun()) {
      await reject(c.id, `DRY RUN: would buy ${decision.qty} at ~$${price.toFixed(2)}`);
      continue;
    }
    const clientOrderId = `al-${c.id}`;
    try {
      const order = await alpaca.submitBracketBuy({
        symbol: c.ticker,
        qty: decision.qty,
        stopPrice: decision.stopPrice,
        targetPrice: decision.targetPrice,
        clientOrderId,
      });
      await sql`INSERT INTO trades (signal_id, ticker, qty, position_pct, entry_order_id, client_order_id, entry_trading_day,
                  stop_price, target_price, spy_entry, status)
                VALUES (${c.id}, ${c.ticker}, ${decision.qty}, ${decision.pct}, ${order.id}, ${clientOrderId}, ${day.today},
                  ${decision.stopPrice}, ${decision.targetPrice}, ${spy?.price ?? null}, 'pending')
                ON CONFLICT (client_order_id) DO NOTHING`;
      await sql`UPDATE signals SET status = 'traded' WHERE id = ${c.id}`;
      heldTickers.add(c.ticker);
      newToday++;
      pilotTrades++;
      cash -= decision.notional;
      bought.push(`${c.ticker} x${decision.qty} (${decision.pct.toFixed(1)}%, score ${score.toFixed(2)})`);
    } catch (e) {
      await reject(c.id, `Order failed: ${(e as Error).message.slice(0, 150)}`);
      rejected++;
    }
  }
  return { bought, rejected, skipped: "" };
}

async function reject(signalId: number, reason: string) {
  await sql`UPDATE signals SET status = 'rejected', rejected_reason = ${reason} WHERE id = ${signalId}`;
}

// ------------------------------------------------------------------ exits

/** Cancels the symbol's open orders (bracket legs), waits for them to clear, then market-sells qty. */
async function cancelAndSell(symbol: string, qty: number, clientOrderId: string): Promise<Order | null> {
  const open = flatten(await alpaca.orders("open")).filter((o) => o.symbol === symbol && !["filled", "canceled"].includes(o.status));
  for (const o of open) await alpaca.cancelOrder(o.id).catch(() => {});
  for (let i = 0; i < 10; i++) {
    const still = flatten(await alpaca.orders("open")).filter(
      (o) => o.symbol === symbol && o.side === "sell" && !["filled", "canceled", "expired"].includes(o.status),
    );
    if (!still.length) break;
    await sleep(700);
  }
  const pos = (await alpaca.positions()).find((p) => p.symbol === symbol);
  const have = pos ? Math.floor(Number(pos.qty)) : 0;
  const sellQty = Math.min(qty, have);
  if (sellQty <= 0) return null;
  return alpaca.submitMarketSell(symbol, sellQty, clientOrderId);
}

async function exitTrade(t: Record<string, any>, reason: string): Promise<string | null> {
  if (env.dryRun()) return `${t.ticker} (dry run)`;
  const order = await cancelAndSell(t.ticker, Number(t.qty), `al-exit-${t.id}-${Date.now() % 100000}`);
  if (!order) return null;
  await sql`UPDATE trades SET exit_order_id = ${order.id}, exit_reason = ${reason} WHERE id = ${t.id}`;
  return `${t.ticker} (${reason})`;
}

/**
 * Sells positions that reached their last allowed day (entry day = day 1), and everything on the
 * last pilot day. Runs at the 45-minutes-before-close job and in every later intraday cycle.
 */
export async function forcedExits(day?: DayInfo): Promise<string[]> {
  const d = day ?? (await dayInfo());
  if (!d.isOpen) return [];
  if (d.minutesToClose === null || d.minutesToClose > 46) return [];
  const rules = await getRules();
  const open = await sql`SELECT *, entry_trading_day::text AS entry_day FROM trades WHERE status = 'open' AND exit_order_id IS NULL`;
  const out: string[] = [];
  for (const t of open) {
    const dayN = holdingDay(String(t.entry_day), d.today, d.all);
    if (dayN >= rules.max_hold_days || d.isLastPilotDay) {
      const r = await exitTrade(t, d.isLastPilotDay && dayN < rules.max_hold_days ? "pilot_end" : "time_limit");
      if (r) out.push(r);
    }
  }
  return out;
}

/** Sells a holding when clearly negative news about it arrives, or when Karthik excludes it (its ticker or its sector). */
export async function newsAndRuleExits(): Promise<string[]> {
  const d = await dayInfo();
  if (!d.isOpen) return [];
  const rules = await getRules();
  const open = await sql`SELECT * FROM trades WHERE status = 'open' AND exit_order_id IS NULL`;
  const out: string[] = [];
  for (const t of open) {
    const excluded = !!exclusionOf(String(t.ticker), rules.excluded_sectors.length ? await sectorOf(String(t.ticker)) : null, rules);
    const bad = await sql`SELECT id FROM signals WHERE ticker = ${t.ticker} AND direction = 'negative' AND confidence >= 0.7
                          AND created_at > ${t.entry_at ?? t.created_at} LIMIT 1`;
    if (excluded || bad.length) {
      const r = await exitTrade(t, excluded ? "rule_change" : "bad_news");
      if (r) out.push(r);
    }
  }
  return out;
}

/** Trims any position that has grown above the cap back under it (rule 1). */
export async function trimOversized(): Promise<string[]> {
  const d = await dayInfo();
  if (!d.isOpen || env.dryRun()) return [];
  const [rules, acct, positions] = await Promise.all([getRules(), accountState(), alpaca.positions()]);
  const out: string[] = [];
  for (const p of positions) {
    const sell = trimQty(Number(p.market_value), Number(p.qty), Number(p.current_price), acct.equity, rules);
    if (sell <= 0) continue;
    const t = (await sql`SELECT * FROM trades WHERE ticker = ${p.symbol} AND status = 'open' ORDER BY id DESC LIMIT 1`)[0];
    const order = await cancelAndSell(p.symbol, sell, `al-trim-${p.symbol}-${Date.now() % 100000}`);
    if (!order) continue;
    const remaining = Math.floor(Number(p.qty)) - sell;
    if (t && remaining > 0) {
      await sleep(1500);
      await alpaca
        .submitOcoSell({
          symbol: p.symbol,
          qty: remaining,
          stopPrice: Number(t.stop_price),
          targetPrice: Number(t.target_price),
          clientOrderId: `al-oco-${t.id}-${Date.now() % 100000}`,
        })
        .catch(() => {});
      await sql`UPDATE trades SET qty = ${remaining} WHERE id = ${t.id}`;
    }
    out.push(`${p.symbol} trimmed by ${sell} shares`);
  }
  return out;
}
