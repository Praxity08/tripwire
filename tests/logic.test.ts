import { describe, expect, it } from "vitest";
import {
  combineScore,
  cumulativeVolumeShare,
  earningsSurprise,
  effectiveHoursSince,
  freshness,
  marketConfirmation,
  marketRegime,
  positionPct,
  roomToMove,
  sizeFactor,
} from "../src/lib/scoring";
import { checkEntry, exclusionOf, trimQty, type EntryContext } from "../src/lib/risk";
import { DEFAULT_RULES } from "../src/lib/config";
import {
  adjustStop,
  adjustThreshold,
  blendImpact,
  classifyTrade,
  shouldRevert,
  updatedTrust,
} from "../src/lib/learning-rules";

describe("scoring factors", () => {
  it("freshness decays with a 6-hour scale", () => {
    expect(freshness(0)).toBe(1);
    expect(freshness(6)).toBeCloseTo(0.368, 2);
    expect(freshness(24)).toBeLessThan(0.02);
  });

  it("room to move falls from 1 at the start to 0.3 at +8%", () => {
    expect(roomToMove(1, 2)).toBe(1);
    expect(roomToMove(5, 2)).toBeCloseTo(0.65, 2);
    expect(roomToMove(9, 2)).toBe(0.3);
    expect(roomToMove(null)).toBe(1);
  });

  it("market confirmation", () => {
    expect(marketConfirmation(0.8, null)).toBe(0.5);
    expect(marketConfirmation(2, null)).toBe(0.75);
    expect(marketConfirmation(4, null)).toBe(1);
    expect(marketConfirmation(4, 1.5)).toBe(0.3);
    expect(marketConfirmation(null, null)).toBe(0.75);
  });

  it("market regime from SPY", () => {
    expect(marketRegime(0.2)).toBe(1);
    expect(marketRegime(-1)).toBe(0.8);
    expect(marketRegime(-2)).toBe(0.5);
  });

  it("earnings surprise is calculated and capped", () => {
    const s = earningsSurprise({ epsActual: 1.1, epsEstimate: 1.0, revenueActual: 105, revenueEstimate: 100, guidanceRaised: false });
    // blended = 0.6*10 + 0.4*5 = 8% → 0.3 + 0.8 = 1.1 → capped at 1
    expect(s?.surprise).toBe(1);
    expect(s?.isMiss).toBe(false);
    const miss = earningsSurprise({ epsActual: 0.9, epsEstimate: 1.0, revenueActual: null, revenueEstimate: null, guidanceRaised: false });
    expect(miss?.isMiss).toBe(true);
    expect(earningsSurprise({ epsActual: null, epsEstimate: null, revenueActual: null, revenueEstimate: null, guidanceRaised: true })).toBeNull();
    const small = earningsSurprise({ epsActual: 1.02, epsEstimate: 1.0, revenueActual: null, revenueEstimate: null, guidanceRaised: true });
    expect(small?.surprise).toBeCloseTo(0.7, 2); // 0.3 + 0.2 + 0.2 guidance
  });

  it("size factor", () => {
    expect(sizeFactor(50e6, 1e9)).toBe(1); // 5% of company value
    expect(sizeFactor(5e6, 10e9)).toBe(0.3);
    expect(sizeFactor(null, 5e9)).toBe(1);
    expect(sizeFactor(null, 100e9)).toBe(0.8);
    expect(sizeFactor(null, 500e9)).toBe(0.6);
  });

  it("combines factors and adds corroboration only to positive scores", () => {
    const f = { impact: 0.9, surprise: 1, confidence: 0.95, sourceTrust: 1, freshness: 0.96, roomToMove: 1, marketConfirmation: 1, marketRegime: 1, corroborationBonus: 0 };
    expect(combineScore(f)).toBeCloseTo(0.821, 2);
    expect(combineScore({ ...f, corroborationBonus: 0.1 })).toBeCloseTo(0.921, 2);
    expect(combineScore({ ...f, impact: 0, corroborationBonus: 0.1 })).toBe(0);
  });

  it("position size grows from 5% at the threshold to the max at 0.8", () => {
    expect(positionPct(0.3, 0.35, 9)).toBe(0);
    expect(positionPct(0.35, 0.35, 9)).toBe(5);
    expect(positionPct(0.9, 0.35, 9)).toBe(9);
    expect(positionPct(0.9, 0.35, 4)).toBe(4);
  });

  it("counts closed-market hours at 10% for freshness", () => {
    const open = new Date("2026-12-15T14:30:00Z");
    const close = new Date("2026-12-15T21:00:00Z");
    const published = new Date("2026-12-14T21:05:00Z"); // after Monday's close
    const now = new Date("2026-12-15T14:45:00Z"); // 15 min into Tuesday
    const h = effectiveHoursSince(published, now, [{ open, close }]);
    expect(h).toBeCloseTo(0.25 + 0.1 * (17.666 - 0.25), 1);
    expect(freshness(h)).toBeGreaterThan(0.65);
  });

  it("intraday volume profile reaches 100% at the close", () => {
    expect(cumulativeVolumeShare(0)).toBe(0);
    expect(cumulativeVolumeShare(30)).toBeCloseTo(0.15);
    expect(cumulativeVolumeShare(390)).toBe(1);
  });
});

function ctx(over: Partial<EntryContext> = {}): EntryContext {
  return {
    rules: DEFAULT_RULES,
    tuning: { threshold: 0.35, stop_loss_pct: 4, take_profit_pct: 6, room_start_pct: 2 },
    ticker: "ABC",
    sector: "Technology",
    eventType: "earnings",
    score: 0.8,
    price: 50,
    avgVolume: 5_000_000,
    newsUrl: "https://example.com/n",
    reason: "Beat estimates",
    equity: 100_000,
    cash: 100_000,
    pendingBuyNotional: 0,
    heldTickers: new Set(),
    openPositionCount: 0,
    newPositionsToday: 0,
    dayPnlPct: 0,
    isMarketOpen: true,
    isLastPilotDay: false,
    pilotTradeCount: 0,
    minutesToClose: 300,
    isMacroDay: false,
    inMacroBlackout: false,
    ...over,
  };
}

describe("risk guard", () => {
  it("sizes a strong signal at 9% with bracket prices", () => {
    const d = checkEntry(ctx());
    expect(d.ok).toBe(true);
    if (d.ok) {
      expect(d.qty).toBe(180); // $9,000 / $50
      expect(d.pct).toBe(9);
      expect(d.stopPrice).toBe(48);
      expect(d.targetPrice).toBe(53);
    }
  });

  it("never spends below the cash buffer", () => {
    const d = checkEntry(ctx({ cash: 8_000 }));
    expect(d.ok).toBe(true);
    if (d.ok) expect(d.notional).toBeLessThanOrEqual(3_000); // 8,000 - 5% of 100,000
    expect(checkEntry(ctx({ cash: 5_000 })).ok).toBe(false);
  });

  it("blocks each hard rule", () => {
    expect(checkEntry(ctx({ score: 0.2 })).ok).toBe(false);
    expect(checkEntry(ctx({ price: 3 })).ok).toBe(false);
    expect(checkEntry(ctx({ avgVolume: 200_000 })).ok).toBe(false);
    expect(checkEntry(ctx({ heldTickers: new Set(["ABC"]) })).ok).toBe(false);
    expect(checkEntry(ctx({ dayPnlPct: -6 })).ok).toBe(false);
    expect(checkEntry(ctx({ isLastPilotDay: true, pilotTradeCount: 20 })).ok).toBe(false);
    expect(checkEntry(ctx({ newsUrl: null })).ok).toBe(false);
    expect(checkEntry(ctx({ isMarketOpen: false })).ok).toBe(false);
    expect(checkEntry(ctx({ inMacroBlackout: true })).ok).toBe(false);
  });

  it("follows rule changes from Karthik", () => {
    const rules = { ...DEFAULT_RULES, max_position_pct: 5, excluded_sectors: ["biotech"] };
    const d = checkEntry(ctx({ rules }));
    expect(d.ok && d.pct).toBe(4);
    expect(checkEntry(ctx({ rules, sector: "Biotechnology" })).ok).toBe(false);
  });

  it("caps size on major-announcement days", () => {
    const d = checkEntry(ctx({ isMacroDay: true }));
    expect(d.ok && d.pct).toBe(6);
  });

  it("trims positions that drift above the cap", () => {
    expect(trimQty(9_000, 100, 90, 100_000, DEFAULT_RULES)).toBe(0);
    expect(trimQty(10_000, 100, 100, 100_000, DEFAULT_RULES)).toBe(10); // back to 9%
  });
});

describe("learning rules", () => {
  it("updates trust in bounded steps", () => {
    expect(updatedTrust(1, 6)).toBe(1.1);
    expect(updatedTrust(1, -1)).toBe(0.95);
    expect(updatedTrust(0.25, -10)).toBe(0.2);
    expect(updatedTrust(1.45, 10)).toBe(1.5);
  });

  it("classifies mistakes", () => {
    const base = { returnPct: -3, extraRetPct: -2, exitReason: "time_limit", firstDayExtraRetPct: -1, moveBeforeEntryPct: 1, roomStartPct: 2, recoveredAboveEntryAfterStop: null, furtherRiseAfterTargetPct: null, sourceAvgReturnPct: 1, eventAvgExtraRetPct: 1 };
    expect(classifyTrade({ ...base, extraRetPct: 0.5 })).toBe("market_dragged");
    expect(classifyTrade({ ...base, firstDayExtraRetPct: -4 })).toBe("wrong_read");
    expect(classifyTrade({ ...base, moveBeforeEntryPct: 4 })).toBe("priced_in");
    expect(classifyTrade({ ...base, sourceAvgReturnPct: -1 })).toBe("bad_source");
    expect(classifyTrade({ ...base, exitReason: "stop_loss", recoveredAboveEntryAfterStop: true })).toBe("stopped_early");
    expect(classifyTrade({ ...base, returnPct: 6, exitReason: "take_profit", furtherRiseAfterTargetPct: 4 })).toBe("sold_early");
    expect(classifyTrade({ ...base, returnPct: 2, extraRetPct: 1 })).toBeNull();
  });

  it("moves the threshold one step on enough evidence", () => {
    const cur = { value: 0.11, min: 0.08, max: 0.25 };
    expect(adjustThreshold(cur, [-1, -2, 0.5, -1], [], false)?.newValue).toBe(0.13);
    expect(adjustThreshold(cur, [-1, -2], [], false)).toBeNull();
    expect(adjustThreshold(cur, [1, 2, 1, 1], [2, 3, 1, 4], true)?.newValue).toBe(0.09);
    expect(adjustThreshold(cur, [1, 2, 1, 1], [2, 3, 1, 4], false)).toBeNull();
  });

  it("widens the stop only when most stop-outs recovered", () => {
    const cur = { value: 4, min: 3, max: 6 };
    expect(adjustStop(cur, [true, true, false])?.newValue).toBe(5);
    expect(adjustStop(cur, [true, false, false])).toBeNull();
    expect(adjustStop({ ...cur, value: 6 }, [true, true, true])).toBeNull();
  });

  it("blends live results into impact by at most 0.1 a day", () => {
    expect(blendImpact(0.7, 30, 0.7, [-4, -4])).toBe(0.6);
    expect(blendImpact(0.7, 30, 0.7, [])).toBe(0.7);
  });

  it("reverts changes that made things worse", () => {
    expect(shouldRevert([1, 2], [-1, -2])).toBe(true);
    expect(shouldRevert([1, 2], [3])).toBe(false);
  });
});

import { keywordClassify } from "../src/lib/keywords";
import { isNoise, sourceKindOf } from "../src/lib/ingest";
import { isTrustedSender } from "../src/lib/inbox";
import { senderAuthenticated } from "../src/lib/email";

describe("news handling", () => {
  it("classifies headlines by keyword", () => {
    expect(keywordClassify("Acme Q3 EPS $1.20 Beats $1.05 Estimate")?.event).toBe("earnings");
    expect(keywordClassify("Acme Q3 EPS $0.90 Misses $1.05 Estimate")?.event).toBe("bad_news");
    expect(keywordClassify("Acme Receives FDA Approval For Drug X")?.event).toBe("fda_approval");
    expect(keywordClassify("Goldman Sachs Upgrades Acme to Buy")?.event).toBe("analyst_upgrade");
    expect(keywordClassify("Acme Downgraded to Neutral")?.event).toBe("bad_news");
    expect(keywordClassify("Acme Awarded $400M Navy Contract")?.event).toBe("contract_win");
    expect(keywordClassify("Acme CEO to speak at conference")).toBeNull();
  });

  it("filters noise and labels sources", () => {
    expect(isNoise("12 Health Care Stocks Moving In Thursday's Pre-Market Session", ["A"])).toBe(true);
    expect(isNoise("Acme Awarded $400M Navy Contract", ["ACME"])).toBe(false);
    expect(sourceKindOf("Acme Announces Buyback", "NEW YORK, Dec. 14, 2026 /PRNewswire/ -- Acme", "")).toBe("press_release");
    expect(sourceKindOf("Morgan Stanley Upgrades Acme", "", "")).toBe("analyst");
    expect(sourceKindOf("Acme reportedly in talks to sell unit", "", "")).toBe("rumor");
  });
});

describe("email trust", () => {
  const trusted = ["squad_1@pg27.mesaschool.co", "@mesaschool.co"];
  it("trusts listed addresses and domains only", () => {
    expect(isTrustedSender("squad_1@pg27.mesaschool.co", trusted)).toBe(true);
    expect(isTrustedSender("karthik@mesaschool.co", trusted)).toBe(true);
    expect(isTrustedSender("grader@pg27.mesaschool.co", trusted)).toBe(true);
    expect(isTrustedSender("karthik@mesaschool.co.evil.com", trusted)).toBe(false);
    expect(isTrustedSender("karthik@gmail.com", trusted)).toBe(false);
  });
  it("checks sender authentication", () => {
    expect(senderAuthenticated("mx.google.com; dkim=pass header.i=@mesaschool.co; spf=pass smtp.mailfrom=karthik@mesaschool.co; dmarc=pass (p=NONE) header.from=mesaschool.co", "karthik@mesaschool.co")).toBe(true);
    expect(senderAuthenticated("mx.google.com; dkim=none; spf=softfail smtp.mailfrom=evil.com; dmarc=fail header.from=mesaschool.co", "karthik@mesaschool.co")).toBe(false);
    expect(senderAuthenticated("mx.google.com; dkim=pass header.i=@pg27.mesaschool.co", "squad_1@pg27.mesaschool.co")).toBe(true);
  });
});

import { z } from "zod";
import { geminiSchema } from "../src/lib/ai";

describe("Gemini schema conversion", () => {
  it("turns nullable fields into type arrays and drops $schema", () => {
    const s = geminiSchema(z.object({ amount: z.number().nullable(), kind: z.enum(["a", "b"]), list: z.array(z.string()) })) as { $schema?: string; required: string[]; properties: Record<string, { type?: unknown; anyOf?: unknown; enum?: string[] }> };
    expect(s.$schema).toBeUndefined();
    expect(s.properties.amount.type).toEqual(["number", "null"]);
    expect(s.properties.amount.anyOf).toBeUndefined();
    expect(s.properties.kind.enum).toEqual(["a", "b"]);
    expect(s.required).toEqual(["amount", "kind", "list"]);
  });
});

describe("exclusionOf (Karthik's exclusions, used for buys and for selling holdings)", () => {
  const rules = { excluded_tickers: ["tsla"], excluded_sectors: ["Energy", "Airlines"] };
  it("excludes by ticker, any case", () => {
    expect(exclusionOf("TSLA", null, rules)).toMatch(/TSLA is excluded/);
  });
  it("excludes a held stock whose sector is banned", () => {
    expect(exclusionOf("OXY", "Energy", rules)).toMatch(/Sector "Energy"/);
    expect(exclusionOf("DAL", "Passenger Airlines", rules)).toMatch(/Airlines/);
  });
  it("leaves other stocks alone, including unknown sectors", () => {
    expect(exclusionOf("AAPL", "Technology", rules)).toBeNull();
    expect(exclusionOf("XYZ", null, rules)).toBeNull();
    expect(exclusionOf("OXY", "Energy", { excluded_tickers: [], excluded_sectors: [" "] })).toBeNull();
  });
});

describe("last pilot day catch-up", () => {
  it("buys while the pilot is short of its trade target and there is time before the forced sale", () => {
    const d = checkEntry(ctx({ isLastPilotDay: true, pilotTradeCount: 16, minutesToClose: 300 }));
    expect(d.ok).toBe(true);
    if (d.ok) expect(d.notes.join(" ")).toContain("17 of 20");
  });
  it("stops once the target is met", () => {
    const d = checkEntry(ctx({ isLastPilotDay: true, pilotTradeCount: 20, minutesToClose: 300 }));
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.rule).toBe("rule 3");
  });
  it("stops 2.5 hours before the close", () => {
    expect(checkEntry(ctx({ isLastPilotDay: true, pilotTradeCount: 16, minutesToClose: 150 })).ok).toBe(false);
    expect(checkEntry(ctx({ isLastPilotDay: true, pilotTradeCount: 16, minutesToClose: null })).ok).toBe(false);
  });
  it("ignores the target on other days", () => {
    expect(checkEntry(ctx({ pilotTradeCount: 40, minutesToClose: 100 })).ok).toBe(true);
  });
});
