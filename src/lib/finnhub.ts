// Finnhub free tier: earnings estimates/actuals and company profiles. Optional: without a key the
// system falls back to Gemini's judgment for surprise and to "unknown size" for the size factor.

import { env } from "./env";

async function fh<T>(path: string): Promise<T | null> {
  const key = env.finnhubKey();
  if (!key) return null;
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`https://finnhub.io/api/v1${path}${sep}token=${key}`, { cache: "no-store" });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 1500));
    return fh<T>(path);
  }
  if (!res.ok) return null;
  return (await res.json()) as T;
}

export interface EarningsRow {
  symbol: string;
  date: string;
  hour: string;
  epsActual: number | null;
  epsEstimate: number | null;
  revenueActual: number | null;
  revenueEstimate: number | null;
}

export async function earningsCalendar(from: string, to: string): Promise<EarningsRow[]> {
  const r = await fh<{ earningsCalendar: EarningsRow[] }>(`/calendar/earnings?from=${from}&to=${to}`);
  return r?.earningsCalendar ?? [];
}

export async function earningsFor(symbol: string, from: string, to: string): Promise<EarningsRow | null> {
  const r = await fh<{ earningsCalendar: EarningsRow[] }>(`/calendar/earnings?from=${from}&to=${to}&symbol=${encodeURIComponent(symbol)}`);
  const rows = r?.earningsCalendar ?? [];
  return rows.sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

export async function profile(symbol: string): Promise<{
  name: string;
  marketCapUsd: number | null;
  sharesOutstanding: number | null;
  sector: string | null;
} | null> {
  const r = await fh<{ name?: string; marketCapitalization?: number; shareOutstanding?: number; finnhubIndustry?: string }>(
    `/stock/profile2?symbol=${encodeURIComponent(symbol)}`,
  );
  if (!r || !r.name) return null;
  return {
    name: r.name,
    marketCapUsd: r.marketCapitalization ? r.marketCapitalization * 1e6 : null,
    sharesOutstanding: r.shareOutstanding ? r.shareOutstanding * 1e6 : null,
    sector: r.finnhubIndustry ?? null,
  };
}
