// The pilot week as a timeline: which session we are in, how far through it, and where each trade sits.
// Positions are in "session units": 0 = the first pilot session's open, n = the last session's close.
// Used by WeekTimeline, PilotWeek and RuleWeek. Tolerates a missing broker calendar (falls back to Mon–Fri).

import { cache } from "react";
import { env } from "./env";
import { dayInfo, holdingDay, sessionsAfter, type Session } from "./market";
import { fmtDay } from "./time";
import type { WeekRow } from "@/components/viz";

export const EXIT_SHORT: Record<string, string> = {
  stop_loss: "stop",
  take_profit: "take-profit",
  time_limit: "3-day limit",
  bad_news: "bad news",
  pilot_end: "pilot end",
  rule_change: "rule change",
  trim: "trim",
};

export const EXIT_LABELS: Record<string, string> = {
  stop_loss: "Stop-loss",
  take_profit: "Take-profit",
  time_limit: "3-day limit",
  bad_news: "Negative news",
  pilot_end: "End of pilot",
  rule_change: "Rule change",
  trim: "Trim",
};

const istTime = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
const weekday = (date: string) => fmtDay(date).split(" ")[0];

export const pilotWeek = cache(async function pilotWeek(now = new Date()) {
  const day = await dayInfo(now).catch(() => null);
  const all: Session[] = day?.all ?? [];
  let sessions = all.filter((s) => s.date >= env.pilotStart() && s.date <= env.pilotEnd());
  if (!sessions.length) {
    // No calendar: assume the five weekdays from the pilot start, 09:30–16:00 ET (14:30–21:00 UTC in December).
    sessions = Array.from({ length: 5 }, (_, i) => {
      const d = new Date(`${env.pilotStart()}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      const date = d.toISOString().slice(0, 10);
      return { date, open: new Date(`${date}T14:30:00Z`), close: new Date(`${date}T21:00:00Z`) };
    });
  }
  const pos = (t: Date | string | null | undefined): number | null => {
    if (!t) return null;
    const x = new Date(t).getTime();
    for (let i = 0; i < sessions.length; i++) {
      const o = sessions[i].open.getTime();
      const c = sessions[i].close.getTime();
      if (x < o) return i;
      if (x < c) return i + (x - o) / (c - o);
    }
    return sessions.length;
  };
  const indexOf = (date: string) => {
    const i = sessions.findIndex((s) => s.date >= date);
    return i < 0 ? sessions.length : i;
  };
  const nowPos = pos(now);
  const todayIndex = Math.min(sessions.length - 1, Math.floor(nowPos ?? 0));
  const inSession = nowPos !== null && nowPos > todayIndex && nowPos < todayIndex + 1;
  return {
    days: sessions.map((s) => fmtDay(s.date)),
    shortDays: sessions.map((s) => weekday(s.date)),
    sessions,
    todayIndex,
    /** 0–1 through today's session (1 once it has closed) */
    progress: nowPos === null ? 0 : Math.min(1, Math.max(0, nowPos - todayIndex)),
    now: nowPos !== null && nowPos > 0 && nowPos < sessions.length ? nowPos : null,
    nowLabel: inSession ? `now ${istTime(now)}` : "now",
    pos,
    indexOf,
    /** Day x of max for an open trade, and the weekday it must be sold by. */
    holding(entryDay: string, maxHold: number) {
      const cal = all.length ? all : sessions;
      const today = day?.today ?? sessions[todayIndex]?.date ?? entryDay;
      const d = Math.max(1, holdingDay(entryDay, today, cal));
      const sellBy = sessionsAfter(entryDay, maxHold - 1, cal);
      return { day: Math.min(d, maxHold + 1), sellBy: sellBy ? weekday(sellBy) : null, sellByDate: sellBy };
    },
  };
});

export type PilotWeekInfo = Awaited<ReturnType<typeof pilotWeek>>;

type TradeLike = {
  ticker: string;
  status: string;
  entry_at?: string | Date | null;
  entry_day: string;
  exit_at?: string | Date | null;
  exit_reason?: string | null;
  return_pct?: string | number | null;
};

/** Rows for WeekTimeline: open trades (held + time left) first, then recently sold. */
export function weekRows(w: PilotWeekInfo, rows: readonly Record<string, unknown>[], maxHold: number, limit = 8): WeekRow[] {
  const trades = rows as unknown as TradeLike[];
  const open = trades.filter((t) => t.status === "open" || t.status === "pending");
  const closed = trades.filter((t) => t.status === "closed");
  const out: WeekRow[] = [];
  for (const t of open) {
    const a = w.pos(t.entry_at ?? null) ?? w.indexOf(t.entry_day);
    const end = Math.min(w.sessions.length, w.indexOf(t.entry_day) + maxHold);
    const now = w.now ?? a;
    const h = w.holding(t.entry_day, maxHold);
    out.push({
      ticker: t.ticker,
      sub: "open",
      bars: [
        { kind: "held", a, b: Math.max(now, a + 0.05), text: now - a > 0.6 ? `day ${h.day} of ${maxHold}` : "" },
        ...(end > now ? [{ kind: "left" as const, a: now, b: end, text: h.sellBy ? `sell by ${h.sellBy}` : "" }] : []),
      ],
    });
  }
  for (const t of closed) {
    const a = w.pos(t.entry_at ?? null) ?? w.indexOf(t.entry_day);
    const b = w.pos(t.exit_at ?? null) ?? a + 0.3;
    const r = Number(t.return_pct);
    out.push({
      ticker: t.ticker,
      sub: "sold",
      bars: [{ kind: "done", a, b: Math.max(b, a + 0.25), text: `${r >= 0 ? "▲" : "▼"}${Math.abs(r).toFixed(1)}% · ${EXIT_SHORT[t.exit_reason ?? ""] ?? t.exit_reason ?? ""}` }],
    });
  }
  return out.slice(0, limit);
}
