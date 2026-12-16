// Pure rules for the nightly learning loop. ARCHITECTURE.md section 3.

import { TRUST_MAX, TRUST_MIN } from "./config";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Source trust after one closed trade. returnPct in %. */
export function updatedTrust(trust: number, returnPct: number): number {
  const step = 0.1 * Math.sign(returnPct) * Math.min(Math.abs(returnPct) / 2, 1);
  return r3(clamp(trust + step, TRUST_MIN, TRUST_MAX));
}

export type MistakeType =
  | "bad_source"
  | "weak_event"
  | "wrong_read"
  | "priced_in"
  | "market_dragged"
  | "stopped_early"
  | "sold_early"
  | "missed_opportunity"
  | "loss_no_clear_cause";

export const MISTAKE_LABELS: Record<MistakeType, string> = {
  bad_source: "Bad source",
  weak_event: "Weak event type",
  wrong_read: "Wrong read of the news",
  priced_in: "Already priced in",
  market_dragged: "Market dragged it down",
  stopped_early: "Stopped out too early",
  sold_early: "Sold too early",
  missed_opportunity: "Missed opportunity",
  loss_no_clear_cause: "Loss, no clear cause",
};

export interface ClosedTradeFacts {
  returnPct: number;
  extraRetPct: number; // vs SPY over the holding period
  exitReason: string;
  firstDayExtraRetPct: number | null; // stock vs SPY on the entry day
  moveBeforeEntryPct: number | null; // move since previous close at the time of the buy
  roomStartPct: number;
  recoveredAboveEntryAfterStop: boolean | null; // within the holding window
  furtherRiseAfterTargetPct: number | null; // max rise after the take-profit fill, within the window
  sourceAvgReturnPct: number | null; // this source's average return across closed trades
  eventAvgExtraRetPct: number | null; // this event type's average extra return in live trades
}

/** Assigns one mistake type to a closed trade, or null when nothing went wrong. */
export function classifyTrade(t: ClosedTradeFacts): MistakeType | null {
  if (t.exitReason === "stop_loss" && t.recoveredAboveEntryAfterStop) return "stopped_early";
  if (t.exitReason === "take_profit" && (t.furtherRiseAfterTargetPct ?? 0) > 3) return "sold_early";
  if (t.returnPct >= 0) return null;
  if (t.extraRetPct >= 0) return "market_dragged";
  if (t.firstDayExtraRetPct !== null && t.firstDayExtraRetPct < -3) return "wrong_read";
  if (t.moveBeforeEntryPct !== null && t.moveBeforeEntryPct > t.roomStartPct) return "priced_in";
  if (t.sourceAvgReturnPct !== null && t.sourceAvgReturnPct < 0) return "bad_source";
  if (t.eventAvgExtraRetPct !== null && t.eventAvgExtraRetPct < 0) return "weak_event";
  return "loss_no_clear_cause";
}

export interface Bounded {
  value: number;
  min: number;
  max: number;
}

export type Adjustment = { newValue: number; reason: string } | null;

/**
 * Threshold: raise 0.02 if traded signals lost vs SPY on average (≥4 trades); lower 0.02 if
 * near-miss rejected signals (the 0.04 band just below the threshold) beat SPY on average (≥4) and the
 * system is behind pace for its trade target.
 */
export function adjustThreshold(
  cur: Bounded,
  tradedExtraRets: number[],
  nearMissExtraRets: number[],
  behindPace: boolean,
): Adjustment {
  if (tradedExtraRets.length >= 4 && avg(tradedExtraRets) < 0) {
    const nv = r3(clamp(cur.value + 0.02, cur.min, cur.max));
    if (nv !== cur.value)
      return { newValue: nv, reason: `Trades that passed the threshold lost ${avg(tradedExtraRets).toFixed(2)} pts vs SPY on average (${tradedExtraRets.length} trades)` };
  }
  if (behindPace && nearMissExtraRets.length >= 4 && avg(nearMissExtraRets) > 0) {
    const nv = r3(clamp(cur.value - 0.02, cur.min, cur.max));
    if (nv !== cur.value)
      return { newValue: nv, reason: `Near-miss signals beat SPY by ${avg(nearMissExtraRets).toFixed(2)} pts on average (${nearMissExtraRets.length}) and trading is behind pace` };
  }
  return null;
}

/** Stop-loss (stored as a positive %): widen 1 point if more than half of ≥3 stop-outs recovered. */
export function adjustStop(cur: Bounded, stopOutsRecovered: boolean[]): Adjustment {
  if (stopOutsRecovered.length < 3) return null;
  const rec = stopOutsRecovered.filter(Boolean).length;
  if (rec * 2 <= stopOutsRecovered.length) return null;
  const nv = clamp(cur.value + 1, cur.min, cur.max);
  return nv === cur.value ? null : { newValue: nv, reason: `${rec} of ${stopOutsRecovered.length} stop-outs recovered above the buy price` };
}

/** Take-profit: raise 1 point if more than half of ≥3 take-profits kept rising more than 3%. */
export function adjustTarget(cur: Bounded, kepRising: boolean[]): Adjustment {
  if (kepRising.length < 3) return null;
  const n = kepRising.filter(Boolean).length;
  if (n * 2 <= kepRising.length) return null;
  const nv = clamp(cur.value + 1, cur.min, cur.max);
  return nv === cur.value ? null : { newValue: nv, reason: `${n} of ${kepRising.length} take-profits kept rising more than 3%` };
}

/** Room-to-move start: 0.5 points earlier after ≥2 "already priced in" losses in a day. */
export function adjustRoomStart(cur: Bounded, pricedInLossesToday: number): Adjustment {
  if (pricedInLossesToday < 2) return null;
  const nv = r3(clamp(cur.value - 0.5, cur.min, cur.max));
  return nv === cur.value ? null : { newValue: nv, reason: `${pricedInLossesToday} losses today where the price had already jumped before the buy` };
}

/**
 * Blend live results into an event type's impact. Each live trade counts as 3 historical events.
 * Moves at most ±0.1 from the current value per day.
 */
export function blendImpact(
  current: number,
  histN: number,
  histImpact: number,
  liveExtraRets3d: number[],
): number {
  if (liveExtraRets3d.length === 0) return current;
  const liveImpact = clamp(avg(liveExtraRets3d) / 5, 0, 1);
  const w = 3 * liveExtraRets3d.length;
  const blended = (histN * histImpact + w * liveImpact) / (histN + w);
  return r3(clamp(blended, current - 0.1, current + 0.1));
}

/** Event-study impact from the average 3-day extra return (needs ≥30 events). */
export function impactFromStudy(avg3dExtraRetPct: number): number {
  return r3(clamp(avg3dExtraRetPct / 5, 0, 1));
}

/** Undo a change if trades made after it did worse vs SPY than trades before it (≥2 after). */
export function shouldRevert(beforeExtraRets: number[], afterExtraRets: number[]): boolean {
  if (afterExtraRets.length < 2 || beforeExtraRets.length < 2) return false;
  return avg(afterExtraRets) < avg(beforeExtraRets);
}
