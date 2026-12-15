// Time helpers. Reports and the dashboard use IST; the market runs on US Eastern time.

const IST = "Asia/Kolkata";
const ET = "America/New_York";

function parts(d: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: p.year, m: p.month, d: p.day, hh: p.hour === "24" ? "00" : p.hour, mm: p.minute };
}

/** YYYY-MM-DD of the given instant in US Eastern time (the trading-day date). */
export function etDate(d = new Date()): string {
  const p = parts(d, ET);
  return `${p.y}-${p.m}-${p.d}`;
}

/** YYYY-MM-DD in IST. */
export function istDate(d = new Date()): string {
  const p = parts(d, IST);
  return `${p.y}-${p.m}-${p.d}`;
}

/** "Mon 14 Dec, 20:15 IST" */
export function fmtIST(d: Date | string | null | undefined, withTime = true): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  const opts: Intl.DateTimeFormatOptions = withTime
    ? { timeZone: IST, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }
    : { timeZone: IST, weekday: "short", day: "numeric", month: "short" };
  const s = new Intl.DateTimeFormat("en-GB", opts).format(date).replace(/,? (\d\d:\d\d)$/, ", $1");
  return withTime ? `${s} IST` : s;
}

/** "Mon 14 Dec" for a YYYY-MM-DD trading day. */
export function fmtDay(day: string | Date): string {
  const s = typeof day === "string" ? day : day.toISOString().slice(0, 10);
  const d = new Date(`${s}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(d);
}

/** Converts an Eastern wall-clock time on a date (e.g. "2026-12-14", "09:30") to a UTC Date. */
export function etToUtc(date: string, hhmm: string): Date {
  for (const offset of ["-05:00", "-04:00"]) {
    const candidate = new Date(`${date}T${hhmm}:00${offset}`);
    const p = parts(candidate, ET);
    if (`${p.hh}:${p.mm}` === hhmm && `${p.y}-${p.m}-${p.d}` === date) return candidate;
  }
  return new Date(`${date}T${hhmm}:00-05:00`);
}

export const hoursBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 3_600_000;

export function toDateString(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}
