// Market context: trading calendar, prices, volume, SPY, macro calendar.

import { alpaca, lastPrice, toConsolidatedVolume, type Snapshot } from "./alpaca";
import { sql } from "./db";
import { env } from "./env";
import { etDate, etToUtc, toDateString } from "./time";
import { cumulativeVolumeShare } from "./scoring";

export interface Session {
  date: string; // YYYY-MM-DD (ET)
  open: Date;
  close: Date;
}

let calendarCache: { key: string; sessions: Session[] } | null = null;

/** Trading sessions between two ET dates (inclusive). */
export async function sessions(start: string, end: string): Promise<Session[]> {
  const key = `${start}:${end}`;
  if (calendarCache?.key === key) return calendarCache.sessions;
  const days = await alpaca.calendar(start, end);
  const s = days.map((d) => ({ date: d.date, open: etToUtc(d.date, d.open), close: etToUtc(d.date, d.close) }));
  calendarCache = { key, sessions: s };
  return s;
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Sessions from ~3 weeks before to ~2 weeks after today; enough for every job. */
export async function nearbySessions(now = new Date()): Promise<Session[]> {
  const today = etDate(now);
  return sessions(addDays(today, -21), addDays(today, 14));
}

export interface DayInfo {
  today: string;
  isTradingDay: boolean;
  session: Session | null;
  isOpen: boolean;
  minutesSinceOpen: number | null;
  minutesToClose: number | null;
  inPilot: boolean;
  isLastPilotDay: boolean;
  previousSession: Session | null;
  nextSession: Session | null;
  all: Session[];
}

export async function dayInfo(now = new Date()): Promise<DayInfo> {
  const all = await nearbySessions(now);
  const today = etDate(now);
  const session = all.find((s) => s.date === today) ?? null;
  const isOpen = !!session && now >= session.open && now < session.close;
  const pilotSessions = all.filter((s) => s.date >= env.pilotStart() && s.date <= env.pilotEnd());
  const lastPilot = pilotSessions[pilotSessions.length - 1]?.date ?? env.pilotEnd();
  return {
    today,
    isTradingDay: !!session,
    session,
    isOpen,
    minutesSinceOpen: session ? (now.getTime() - session.open.getTime()) / 60000 : null,
    minutesToClose: session ? (session.close.getTime() - now.getTime()) / 60000 : null,
    inPilot: today >= env.pilotStart() && today <= env.pilotEnd(),
    isLastPilotDay: today === lastPilot,
    previousSession: [...all].reverse().find((s) => s.date < today) ?? null,
    nextSession: all.find((s) => s.date > today) ?? null,
    all,
  };
}

/** Trading day number of `today` counting the entry day as day 1. */
export function holdingDay(entryDay: string, today: string, all: Session[]): number {
  return all.filter((s) => s.date >= entryDay && s.date <= today).length;
}

/** The trading date `n` sessions after `day` (n=0 → day itself if a session). */
export function sessionsAfter(day: string, n: number, all: Session[]): string | null {
  const after = all.filter((s) => s.date >= day);
  return after[n]?.date ?? null;
}

// ------------------------------------------------------------------ quotes

export interface Quote {
  price: number | null;
  prevClose: number | null;
  changePct: number | null;
  dayVolumeFeed: number | null; // volume so far today on the configured feed
}

export function quoteFrom(s: Snapshot | undefined): Quote {
  const price = lastPrice(s);
  const prevClose = s?.prevDailyBar?.c ?? null;
  return {
    price,
    prevClose,
    changePct: price && prevClose ? ((price - prevClose) / prevClose) * 100 : null,
    dayVolumeFeed: s?.dailyBar?.v ?? null,
  };
}

export async function quotes(symbols: string[]): Promise<Record<string, Quote>> {
  const uniq = [...new Set(symbols.map((s) => s.toUpperCase()))];
  if (!uniq.length) return {};
  const snaps = await alpaca.snapshots(uniq);
  return Object.fromEntries(uniq.map((s) => [s, quoteFrom(snaps[s])]));
}

// ------------------------------------------------------------------ volume

/**
 * 20-day average daily volume on the configured feed (raw) plus the consolidated-equivalent.
 * Cached in company_profiles for 20 hours.
 */
export async function avgVolumes(symbols: string[]): Promise<Record<string, { feed: number; consolidated: number } | null>> {
  const uniq = [...new Set(symbols.map((s) => s.toUpperCase()))];
  const out: Record<string, { feed: number; consolidated: number } | null> = {};
  if (!uniq.length) return out;
  const cached = await sql`SELECT ticker, avg_volume FROM company_profiles
                           WHERE ticker = ANY(${uniq}) AND avg_volume IS NOT NULL AND updated_at > now() - interval '20 hours'`;
  for (const r of cached) {
    const consolidated = Number(r.avg_volume);
    const feed = env.alpacaFeed() === "sip" ? consolidated : consolidated * env.iexVolumeShare();
    out[r.ticker] = { feed, consolidated };
  }
  const missing = uniq.filter((s) => !(s in out));
  if (missing.length) {
    const start = new Date(Date.now() - 40 * 86400_000).toISOString().slice(0, 10);
    const bars = await alpaca.bars({ symbols: missing, timeframe: "1Day", start });
    const today = etDate();
    for (const s of missing) {
      const b = (bars[s] ?? []).filter((x) => x.t.slice(0, 10) < today).slice(-20);
      if (b.length < 5) {
        out[s] = null;
        continue;
      }
      const feed = b.reduce((a, x) => a + x.v, 0) / b.length;
      const consolidated = toConsolidatedVolume(feed);
      out[s] = { feed, consolidated };
      await sql`INSERT INTO company_profiles (ticker, avg_volume, updated_at) VALUES (${s}, ${consolidated}, now())
                ON CONFLICT (ticker) DO UPDATE SET avg_volume = EXCLUDED.avg_volume, updated_at = now()`;
    }
  }
  return out;
}

/** Relative volume: today's volume so far vs normal volume by this time of day. null before the open. */
export function relativeVolume(dayVolumeFeed: number | null, avgFeed: number | null, minutesSinceOpen: number | null): number | null {
  if (dayVolumeFeed === null || !avgFeed || minutesSinceOpen === null || minutesSinceOpen < 5) return null;
  const expected = avgFeed * cumulativeVolumeShare(minutesSinceOpen);
  return expected > 0 ? dayVolumeFeed / expected : null;
}

// ------------------------------------------------------------------ macro calendar

export async function macroStatus(now: Date, rules: { macro_blackout_before_min: number; macro_blackout_after_min: number }) {
  const today = etDate(now);
  const rows = await sql`SELECT event, at FROM macro_calendar WHERE at > now() - interval '2 days' AND at < now() + interval '2 days'`;
  const todays = rows.filter((r) => etDate(new Date(r.at)) === today);
  const blackout = todays.find((r) => {
    const t = new Date(r.at).getTime();
    return now.getTime() >= t - rules.macro_blackout_before_min * 60000 && now.getTime() <= t + rules.macro_blackout_after_min * 60000;
  });
  return {
    isMacroDay: todays.length > 0,
    inBlackout: !!blackout,
    events: todays.map((r) => ({ event: String(r.event), at: new Date(r.at) })),
  };
}

// ------------------------------------------------------------------ tradability

const assetCache = new Map<string, boolean>();
const OK_EXCHANGES = new Set(["NYSE", "NASDAQ", "ARCA", "AMEX", "BATS", "NYSEARCA"]);

export async function isTradable(symbol: string): Promise<boolean> {
  const s = symbol.toUpperCase();
  if (assetCache.has(s)) return assetCache.get(s)!;
  if (!/^[A-Z]{1,5}$/.test(s)) {
    assetCache.set(s, false);
    return false;
  }
  try {
    const a = await alpaca.asset(s);
    const ok = a.tradable && a.status === "active" && a.class === "us_equity" && OK_EXCHANGES.has(a.exchange);
    assetCache.set(s, ok);
    return ok;
  } catch {
    assetCache.set(s, false);
    return false;
  }
}

export async function spyQuote(): Promise<Quote> {
  return (await quotes(["SPY"])).SPY;
}

export { toDateString };

/** SPY close on the last session before the pilot started: the benchmark's starting point. */
export async function spyBaseline(): Promise<number | null> {
  const start = env.pilotStart();
  const from = new Date(new Date(`${start}T12:00:00Z`).getTime() - 10 * 86400_000).toISOString().slice(0, 10);
  const bars = await alpaca.bars({ symbols: ["SPY"], timeframe: "1Day", start: from });
  const before = (bars.SPY ?? []).filter((b) => b.t.slice(0, 10) < start);
  return before.length ? before[before.length - 1].c : null;
}
