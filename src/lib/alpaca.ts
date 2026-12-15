// Alpaca REST client: paper trading + market data + news. Paper endpoint only (see env.ts).

import { env } from "./env";
import { refuseInSampleMode, sampleAccount, sampleMode, samplePositions } from "./sample";

async function call<T>(base: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "APCA-API-KEY-ID": env.alpacaKey(),
      "APCA-API-SECRET-KEY": env.alpacaSecret(),
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Alpaca ${init.method || "GET"} ${path} → ${res.status}: ${body.slice(0, 300)}`);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const trading = <T>(path: string, init?: RequestInit) => {
  // Sample mode (local demo only) never writes to the broker.
  if (init?.method && init.method !== "GET") refuseInSampleMode(`broker ${init.method} ${path.split("?")[0]}`);
  return call<T>(env.alpacaTradingBase, path, init);
};
const data = <T>(path: string, init?: RequestInit) => call<T>(env.alpacaDataBase, path, init);

export interface Account {
  cash: string;
  equity: string;
  last_equity: string;
  buying_power: string;
  status: string;
}
export interface Clock {
  timestamp: string;
  is_open: boolean;
  next_open: string;
  next_close: string;
}
export interface CalendarDay {
  date: string;
  open: string;
  close: string;
}
export interface Position {
  symbol: string;
  qty: string;
  avg_entry_price: string;
  current_price: string;
  market_value: string;
  lastday_price: string;
  unrealized_plpc: string;
}
export interface Order {
  id: string;
  client_order_id: string;
  symbol: string;
  side: "buy" | "sell";
  type: string;
  qty: string;
  filled_qty: string;
  filled_avg_price: string | null;
  status: string;
  order_class: string;
  created_at: string;
  filled_at: string | null;
  stop_price: string | null;
  limit_price: string | null;
  legs?: Order[] | null;
}
export interface NewsItem {
  id: number;
  headline: string;
  author: string;
  created_at: string;
  updated_at: string;
  summary: string;
  content: string;
  url: string;
  symbols: string[];
  source: string;
}
export interface Bar {
  t: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}
export interface Snapshot {
  latestTrade?: { p: number; t: string };
  latestQuote?: { ap: number; bp: number };
  minuteBar?: Bar;
  dailyBar?: Bar;
  prevDailyBar?: Bar;
}

export const alpaca = {
  account: () => (sampleMode() ? sampleAccount() : trading<Account>("/v2/account")),
  clock: () => trading<Clock>("/v2/clock"),
  calendar: (start: string, end: string) => trading<CalendarDay[]>(`/v2/calendar?start=${start}&end=${end}`),
  positions: () => (sampleMode() ? samplePositions() : trading<Position[]>("/v2/positions")),
  asset: (symbol: string) =>
    trading<{ symbol: string; tradable: boolean; status: string; exchange: string; class: string }>(
      `/v2/assets/${encodeURIComponent(symbol)}`,
    ),
  orders: (status: "open" | "closed" | "all", after?: string) =>
    trading<Order[]>(`/v2/orders?status=${status}&limit=500&nested=true&direction=desc${after ? `&after=${encodeURIComponent(after)}` : ""}`),
  orderByClientId: (clientOrderId: string) =>
    trading<Order>(`/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(clientOrderId)}`),
  order: (id: string) => trading<Order>(`/v2/orders/${id}?nested=true`),
  cancelOrder: (id: string) => trading<void>(`/v2/orders/${id}`, { method: "DELETE" }),

  /** Market buy with a GTC bracket (stop-loss + take-profit) so exits work across days. */
  submitBracketBuy: (p: { symbol: string; qty: number; stopPrice: number; targetPrice: number; clientOrderId: string }) =>
    trading<Order>("/v2/orders", {
      method: "POST",
      body: JSON.stringify({
        symbol: p.symbol,
        qty: String(p.qty),
        side: "buy",
        type: "market",
        time_in_force: "gtc",
        order_class: "bracket",
        client_order_id: p.clientOrderId,
        take_profit: { limit_price: p.targetPrice.toFixed(2) },
        stop_loss: { stop_price: p.stopPrice.toFixed(2) },
      }),
    }),

  /** Market sell of `qty` shares (used after cancelling the bracket legs). */
  submitMarketSell: (symbol: string, qty: number, clientOrderId: string) =>
    trading<Order>("/v2/orders", {
      method: "POST",
      body: JSON.stringify({ symbol, qty: String(qty), side: "sell", type: "market", time_in_force: "day", client_order_id: clientOrderId }),
    }),

  /** Sell-side OCO (take-profit limit + stop) protecting shares that remain after a trim. */
  submitOcoSell: (p: { symbol: string; qty: number; stopPrice: number; targetPrice: number; clientOrderId: string }) =>
    trading<Order>("/v2/orders", {
      method: "POST",
      body: JSON.stringify({
        symbol: p.symbol,
        qty: String(p.qty),
        side: "sell",
        type: "limit",
        time_in_force: "gtc",
        order_class: "oco",
        client_order_id: p.clientOrderId,
        take_profit: { limit_price: p.targetPrice.toFixed(2) },
        stop_loss: { stop_price: p.stopPrice.toFixed(2) },
      }),
    }),

  news: async (p: { start: string; end?: string; symbols?: string[]; limit?: number; maxPages?: number }) => {
    const out: NewsItem[] = [];
    let token: string | undefined;
    const maxPages = p.maxPages ?? 10;
    for (let i = 0; i < maxPages; i++) {
      const qs = new URLSearchParams({
        start: p.start,
        limit: String(p.limit ?? 50),
        sort: "desc",
        include_content: "true",
        exclude_contentless: "false",
      });
      if (p.end) qs.set("end", p.end);
      if (p.symbols?.length) qs.set("symbols", p.symbols.join(","));
      if (token) qs.set("page_token", token);
      const r = await data<{ news: NewsItem[]; next_page_token: string | null }>(`/v1beta1/news?${qs}`);
      out.push(...(r.news || []));
      if (!r.next_page_token) break;
      token = r.next_page_token;
    }
    return out;
  },

  snapshots: async (symbols: string[]): Promise<Record<string, Snapshot>> => {
    const out: Record<string, Snapshot> = {};
    for (let i = 0; i < symbols.length; i += 100) {
      const chunk = symbols.slice(i, i + 100);
      const r = await data<Record<string, Snapshot>>(
        `/v2/stocks/snapshots?symbols=${encodeURIComponent(chunk.join(","))}&feed=${env.alpacaFeed()}`,
      );
      Object.assign(out, r);
    }
    return out;
  },

  bars: async (p: { symbols: string[]; timeframe: string; start: string; end?: string; limit?: number }) => {
    const out: Record<string, Bar[]> = {};
    for (let i = 0; i < p.symbols.length; i += 100) {
      const chunk = p.symbols.slice(i, i + 100);
      let token: string | undefined;
      for (let page = 0; page < 50; page++) {
        const qs = new URLSearchParams({
          symbols: chunk.join(","),
          timeframe: p.timeframe,
          start: p.start,
          limit: String(p.limit ?? 10000),
          adjustment: "raw",
          feed: env.alpacaFeed(),
        });
        if (p.end) qs.set("end", p.end);
        if (token) qs.set("page_token", token);
        const r = await data<{ bars: Record<string, Bar[]>; next_page_token: string | null }>(`/v2/stocks/bars?${qs}`);
        for (const [sym, bars] of Object.entries(r.bars || {})) (out[sym] ||= []).push(...bars);
        if (!r.next_page_token) break;
        token = r.next_page_token;
      }
    }
    return out;
  },

  portfolioHistory: (period = "1M", timeframe = "1H") =>
    trading<{ timestamp: number[]; equity: (number | null)[]; profit_loss_pct: (number | null)[] }>(
      `/v2/account/portfolio/history?period=${period}&timeframe=${timeframe}&extended_hours=false`,
    ),
};

/** Last traded price from a snapshot. */
export function lastPrice(s: Snapshot | undefined): number | null {
  return s?.latestTrade?.p ?? s?.minuteBar?.c ?? s?.dailyBar?.c ?? null;
}

/** Converts volume from the configured feed to a consolidated-market equivalent. */
export function toConsolidatedVolume(v: number): number {
  return env.alpacaFeed() === "sip" ? v : v / env.iexVolumeShare();
}
