// Plain names and bounds for learning-change parameters (see src/lib/learning.ts → logChange).

import {
  DEFAULT_TUNING,
  EVENT_LABELS,
  SOURCE_LABELS,
  type EventType,
  type SourceKind,
  type TuningKey,
} from "@/lib/config";

export const TUNE_LABEL: Record<
  TuningKey,
  { name: string; unit: string; rule: string }
> = {
  threshold: {
    name: "Score threshold",
    unit: "",
    rule: "Up 0.02 if trades that passed it lost vs SPY over 2 days (4+ trades). Down 0.02 if near-misses (within 0.04 below the line) beat SPY (4+) and trading is behind the 20-trade pace.",
  },
  stop_loss_pct: {
    name: "Stop-loss",
    unit: "%",
    rule: "Widened by 1 point if more than half of stop-outs (3+) recovered.",
  },
  take_profit_pct: {
    name: "Take-profit",
    unit: "%",
    rule: "Raised by 1 point if more than half of take-profits (3+) kept rising.",
  },
  room_start_pct: {
    name: "Room-to-move start",
    unit: "%",
    rule: "Starts the penalty 0.5 points earlier after 2+ “already priced in” losses in a day.",
  },
};

/** Display name and, where known, the allowed range of a logged parameter. */
export function describeParam(
  p: string,
  tuning?: Partial<Record<TuningKey, { min: number; max: number }>>,
): { name: string; lo?: number; hi?: number } {
  if (p.startsWith("source_trust:")) {
    const k = p.slice("source_trust:".length) as SourceKind;
    return {
      name: `Source trust · ${SOURCE_LABELS[k] ?? k}`,
      lo: 0.2,
      hi: 1.5,
    };
  }
  if (p.startsWith("impact:")) {
    const k = p.slice("impact:".length) as EventType;
    return { name: `Event impact · ${EVENT_LABELS[k] ?? k}` };
  }
  if (p in DEFAULT_TUNING) {
    const k = p as TuningKey;
    return {
      name: TUNE_LABEL[k].name,
      lo: tuning?.[k]?.min ?? DEFAULT_TUNING[k].min,
      hi: tuning?.[k]?.max ?? DEFAULT_TUNING[k].max,
    };
  }
  return { name: p.replace(/_/g, " ") };
}
