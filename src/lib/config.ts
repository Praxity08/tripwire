import { z } from "zod";

/** Event types the signal engine may assign. See ARCHITECTURE.md section 2.3. */
export const EVENT_TYPES = [
  "earnings",
  "fda_approval",
  "contract_win",
  "insider_buying",
  "buyback",
  "analyst_upgrade",
  "acquisition_target",
  "bad_news",
  "macro",
  "other",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Starting impact per event type, replaced by the event study once it has 30+ events. */
export const STARTING_IMPACT: Record<EventType, number> = {
  earnings: 0.9,
  fda_approval: 0.9,
  contract_win: 0.7,
  insider_buying: 0.6,
  buyback: 0.5,
  analyst_upgrade: 0.4,
  acquisition_target: 0.2,
  bad_news: 0,
  macro: 0,
  other: 0,
};

/** Event types that can lead to a buy. bad_news / macro / other never do. */
export const BUYABLE_EVENTS: EventType[] = [
  "earnings",
  "fda_approval",
  "contract_win",
  "insider_buying",
  "buyback",
  "analyst_upgrade",
  "acquisition_target",
];

export const SOURCE_KINDS = [
  "sec_8k",
  "sec_form4",
  "press_release",
  "benzinga_article",
  "analyst",
  "rumor",
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const STARTING_TRUST: Record<SourceKind, number> = {
  sec_8k: 1.0,
  sec_form4: 1.0,
  press_release: 0.9,
  benzinga_article: 0.7,
  analyst: 0.5,
  rumor: 0.3,
};
export const TRUST_MIN = 0.2;
export const TRUST_MAX = 1.5;

export const SOURCE_LABELS: Record<SourceKind, string> = {
  sec_8k: "SEC 8-K filing",
  sec_form4: "SEC Form 4 filing",
  press_release: "Company press release",
  benzinga_article: "Benzinga news article",
  analyst: "Analyst rating change",
  rumor: "Rumor / unconfirmed report",
};

export const EVENT_LABELS: Record<EventType, string> = {
  earnings: "Earnings results",
  fda_approval: "FDA approval / trial success",
  contract_win: "Contract win",
  insider_buying: "Insider buying cluster",
  buyback: "Share buyback",
  analyst_upgrade: "Analyst upgrade",
  acquisition_target: "Acquisition target",
  bad_news: "Bad news",
  macro: "Economy-wide news",
  other: "Other",
};

/**
 * Pilot rules. Karthik's emails can change any of these; learning never does.
 * Percentages are percent of portfolio equity.
 */
export const RulesSchema = z.object({
  max_position_pct: z.number().min(1).max(100),
  entry_buffer_pct: z.number().min(0).max(5),
  cash_buffer_pct: z.number().min(0).max(50),
  max_hold_days: z.number().int().min(1).max(10),
  min_price: z.number().min(0),
  min_avg_volume: z.number().min(0),
  daily_loss_kill_pct: z.number().min(0.5).max(50),
  macro_day_max_pct: z.number().min(0).max(100),
  macro_blackout_before_min: z.number().min(0),
  macro_blackout_after_min: z.number().min(0),
  max_open_positions: z.number().int().min(1).max(50),
  max_new_positions_per_day: z.number().int().min(0).max(50),
  min_trades_target: z.number().int().min(0),
  excluded_tickers: z.array(z.string()),
  excluded_sectors: z.array(z.string()),
  allowed_event_types: z.array(z.enum(EVENT_TYPES)).nullable(),
  custom_instructions: z.array(z.string()),
});
export type Rules = z.infer<typeof RulesSchema>;

export const DEFAULT_RULES: Rules = {
  max_position_pct: 10,
  entry_buffer_pct: 1,
  cash_buffer_pct: 5,
  max_hold_days: 3,
  min_price: 5,
  min_avg_volume: 1_000_000,
  daily_loss_kill_pct: 5,
  macro_day_max_pct: 6,
  macro_blackout_before_min: 30,
  macro_blackout_after_min: 15,
  max_open_positions: 12,
  max_new_positions_per_day: 8,
  min_trades_target: 20,
  excluded_tickers: [],
  excluded_sectors: [],
  allowed_event_types: null,
  custom_instructions: [],
};

/** Tuning settings the learning loop may move within bounds (ARCHITECTURE.md 3.3). */
export const DEFAULT_TUNING = {
  // Recalibrated 16 Dec from 0.35: a product of 8 factors lands far lower than first assumed
  // (pilot night 1: 112 signals, best 0.196, mean 0.027), so 0.35 could never be reached.
  threshold: { value: 0.11, min: 0.08, max: 0.25 },
  stop_loss_pct: { value: 4, min: 3, max: 6 },
  take_profit_pct: { value: 6, min: 4, max: 10 },
  room_start_pct: { value: 2, min: 1, max: 3 },
} as const;
export type TuningKey = keyof typeof DEFAULT_TUNING;
export type Tuning = Record<TuningKey, number>;

/** 8-K item codes that code maps to an event type before Gemini reads the filing. */
export const ITEM_CODE_EVENTS: Record<string, EventType | null> = {
  "1.01": "contract_win", // major agreement; Gemini decides contract vs acquisition
  "1.03": "bad_news", // bankruptcy
  "2.02": "earnings",
  "3.01": "bad_news", // delisting notice
  "4.02": "bad_news", // past financials unreliable
  "5.02": null, // executive change: Gemini decides if it is bad news
  "7.01": null,
  "8.01": null,
};
