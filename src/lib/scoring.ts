// Pure scoring functions. ARCHITECTURE.md section 2.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, dp = 3) => Math.round(v * 10 ** dp) / 10 ** dp;

/** exp(-hours_old / 6), in [0, 1]. */
export function freshness(hoursOld: number): number {
  return round(clamp(Math.exp(-Math.max(0, hoursOld) / 6), 0, 1));
}

/**
 * How much of the move may be left. moveSincePrevClosePct is the stock's move (in %) since the
 * previous close in the news direction. Up to roomStartPct → 1.0, falling linearly to 0.3 at +8%.
 */
export function roomToMove(moveSincePrevClosePct: number | null, roomStartPct = 2): number {
  if (moveSincePrevClosePct === null || !Number.isFinite(moveSincePrevClosePct)) return 1;
  const m = moveSincePrevClosePct;
  if (m <= roomStartPct) return 1;
  if (m >= 8) return 0.3;
  return round(1 - (0.7 * (m - roomStartPct)) / (8 - roomStartPct));
}

/**
 * Is the market reacting? rvol = volume so far / normal volume by this time of day.
 * priceAgainstPct = how far (in %) the price is moving against the news direction (positive number = against).
 * Unknown volume (e.g. before the open) scores a neutral 0.75 and is re-checked at entry.
 */
export function marketConfirmation(rvol: number | null, priceAgainstPct: number | null): number {
  if (priceAgainstPct !== null && priceAgainstPct > 1) return 0.3;
  if (rvol === null || !Number.isFinite(rvol)) return 0.75;
  if (rvol <= 1) return 0.5;
  if (rvol >= 3) return 1;
  return round(0.5 + 0.25 * (rvol - 1));
}

/** Whole-market check from SPY's change on the day (in %). */
export function marketRegime(spyChangePct: number | null): number {
  if (spyChangePct === null || !Number.isFinite(spyChangePct)) return 1;
  if (spyChangePct > -0.5) return 1;
  if (spyChangePct >= -1.5) return 0.8;
  return 0.5;
}

export interface EarningsNumbers {
  epsActual: number | null;
  epsEstimate: number | null;
  revenueActual: number | null;
  revenueEstimate: number | null;
  guidanceRaised: boolean;
}

/**
 * Calculated earnings surprise (ARCHITECTURE.md 2.2). Returns null when there is no estimate to
 * compare with, so the caller falls back to Gemini's judgment.
 */
export function earningsSurprise(n: EarningsNumbers): {
  surprise: number;
  blendedPct: number;
  isMiss: boolean;
} | null {
  const parts: { w: number; pct: number }[] = [];
  if (n.epsActual !== null && n.epsEstimate !== null && n.epsEstimate !== 0) {
    parts.push({ w: 0.6, pct: ((n.epsActual - n.epsEstimate) / Math.abs(n.epsEstimate)) * 100 });
  }
  if (n.revenueActual !== null && n.revenueEstimate !== null && n.revenueEstimate > 0) {
    parts.push({ w: 0.4, pct: ((n.revenueActual - n.revenueEstimate) / n.revenueEstimate) * 100 });
  }
  if (parts.length === 0) return null;
  const wsum = parts.reduce((s, p) => s + p.w, 0);
  const blended = parts.reduce((s, p) => s + p.w * p.pct, 0) / wsum;
  let surprise = clamp(0.3 + blended / 10, 0.3, 1);
  if (n.guidanceRaised) surprise = Math.min(1, surprise + 0.2);
  return { surprise: round(surprise), blendedPct: round(blended, 2), isMiss: blended < 0 };
}

/** Company size adjustment (ARCHITECTURE.md 2.5). */
export function sizeFactor(statedAmountUsd: number | null, marketCapUsd: number | null): number {
  if (statedAmountUsd && statedAmountUsd > 0 && marketCapUsd && marketCapUsd > 0) {
    return round(clamp((statedAmountUsd / marketCapUsd) * 20, 0.3, 1));
  }
  if (!marketCapUsd) return 0.9; // unknown size: mild discount
  if (marketCapUsd < 10e9) return 1;
  if (marketCapUsd <= 200e9) return 0.8;
  return 0.6;
}

export interface ScoreFactors {
  impact: number; // base impact × size factor
  surprise: number;
  confidence: number;
  sourceTrust: number;
  freshness: number;
  roomToMove: number;
  marketConfirmation: number;
  marketRegime: number;
  corroborationBonus: number; // 0 or 0.1
}

export function combineScore(f: ScoreFactors): number {
  const product =
    f.impact *
    f.surprise *
    f.confidence *
    f.sourceTrust *
    f.freshness *
    f.roomToMove *
    f.marketConfirmation *
    f.marketRegime;
  return round(product + (product > 0 ? f.corroborationBonus : 0));
}

/**
 * Position size in % of equity: 5% at the threshold rising linearly to maxEntryPct at a score of 0.8.
 * Returns 0 below the threshold.
 */
export function positionPct(score: number, threshold: number, maxEntryPct: number): number {
  if (score < threshold || maxEntryPct <= 0) return 0;
  const minPct = Math.min(5, maxEntryPct);
  const top = Math.max(threshold + 0.01, 0.8);
  const t = clamp((score - threshold) / (top - threshold), 0, 1);
  return round(minPct + (maxEntryPct - minPct) * t, 2);
}

/** Human-readable breakdown, stored with the signal and shown in reports. */
export function describeFactors(f: ScoreFactors, score: number): string {
  const parts = [
    `impact ${f.impact.toFixed(2)}`,
    `surprise ${f.surprise.toFixed(2)}`,
    `confidence ${f.confidence.toFixed(2)}`,
    `source trust ${f.sourceTrust.toFixed(2)}`,
    `freshness ${f.freshness.toFixed(2)}`,
    `room to move ${f.roomToMove.toFixed(2)}`,
    `market confirmation ${f.marketConfirmation.toFixed(2)}`,
    `market regime ${f.marketRegime.toFixed(2)}`,
  ];
  if (f.corroborationBonus) parts.push(`+${f.corroborationBonus.toFixed(2)} corroboration`);
  return `${parts.join(" × ")} = ${score.toFixed(2)}`;
}

/**
 * Expected share of a day's volume traded by `minutesSinceOpen` (U-shaped intraday profile,
 * heavier at the open and close). Used to turn average daily volume into "normal volume by now".
 */
export function cumulativeVolumeShare(minutesSinceOpen: number): number {
  const m = clamp(minutesSinceOpen, 0, 390);
  // Piecewise-linear approximation: 0-30 min 15%, to 60 min 23%, to 330 min 78%, to 390 min 100%.
  const pts: [number, number][] = [
    [0, 0],
    [30, 0.15],
    [60, 0.23],
    [330, 0.78],
    [390, 1],
  ];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x0, y0] = pts[i - 1];
    if (m <= x1) return y0 + ((y1 - y0) * (m - x0)) / (x1 - x0);
  }
  return 1;
}

/**
 * Hours of "market time" since publication: regular-session hours count fully, closed-market hours
 * count at closedWeight. Overnight news (most earnings) is not treated as stale at the next open,
 * because the room-to-move factor already accounts for any pre-market jump.
 */
export function effectiveHoursSince(
  published: Date,
  now: Date,
  sessions: { open: Date; close: Date }[],
  closedWeight = 0.1,
): number {
  const total = Math.max(0, (now.getTime() - published.getTime()) / 3_600_000);
  let regular = 0;
  for (const s of sessions) {
    const a = Math.max(s.open.getTime(), published.getTime());
    const b = Math.min(s.close.getTime(), now.getTime());
    if (b > a) regular += (b - a) / 3_600_000;
  }
  return regular + closedWeight * Math.max(0, total - regular);
}
