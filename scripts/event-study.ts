// Offline event study: how did stocks actually move (vs SPY) in the 1-3 trading days after each
// kind of news event? Results replace the starting impact for event types with 30+ events.
//
// Usage: npx tsx --env-file=.env.local scripts/event-study.ts [--days 30] [--ai] [--dry]
//   --ai     classify headlines with Gemini Flash-Lite (well under $1 for 30 days) instead of keywords
//   --dry    print results without writing to the database

import { alpaca, toConsolidatedVolume, type Bar, type NewsItem } from "../src/lib/alpaca";
import { classifyHeadlines } from "../src/lib/ai";
import { BUYABLE_EVENTS, type EventType } from "../src/lib/config";
import { sql } from "../src/lib/db";
import { isNoise } from "../src/lib/ingest";
import { impactFromStudy } from "../src/lib/learning-rules";
import { sessions } from "../src/lib/market";
import { keywordClassify, type Dir } from "../src/lib/keywords";

const args = process.argv.slice(2);
const DAYS = (args.includes("--days") && Number(args[args.indexOf("--days") + 1])) || 30;
const USE_AI = args.includes("--ai");
const DRY = args.includes("--dry");

async function fetchNews(days: number): Promise<NewsItem[]> {
  const out: NewsItem[] = [];
  const end = new Date();
  // Page through in 2-day windows so no single query runs too long.
  for (let d = days; d > 0; d -= 2) {
    const start = new Date(end.getTime() - d * 86400_000).toISOString();
    const stop = new Date(end.getTime() - Math.max(0, d - 2) * 86400_000).toISOString();
    const items = await alpaca.news({ start, end: stop, limit: 50, maxPages: 60 });
    out.push(...items);
    process.stdout.write(`\rnews fetched: ${out.length}`);
  }
  console.log();
  return out;
}

async function main() {
  const news = (await fetchNews(DAYS)).filter((n) => n.symbols?.length >= 1 && n.symbols.length <= 2 && !isNoise(n.headline, n.symbols));
  console.log(`${news.length} single-company items after filtering`);

  let labels: Map<string, { event: EventType; direction: Dir }>;
  if (USE_AI) {
    labels = new Map();
    for (let i = 0; i < news.length; i += 150) {
      const batch = news.slice(i, i + 150).map((n) => ({ id: String(n.id), text: n.headline }));
      const res = await classifyHeadlines("event_study", batch);
      for (const r of res) labels.set(r.id, { event: r.event_type, direction: r.direction });
      process.stdout.write(`\rclassified: ${Math.min(i + 150, news.length)}`);
    }
    console.log();
  } else {
    labels = new Map(news.map((n) => [String(n.id), keywordClassify(n.headline)]).filter(([, v]) => v) as [string, { event: EventType; direction: Dir }][]);
  }

  // One event per ticker per day (repeat articles about the same event are common).
  const events: { ticker: string; event: EventType; direction: Dir; published: Date }[] = [];
  const seen = new Set<string>();
  for (const n of news) {
    const l = labels.get(String(n.id));
    if (!l || l.direction === "neutral") continue;
    const key = `${n.symbols[0]}:${l.event}:${n.created_at.slice(0, 10)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    events.push({ ticker: n.symbols[0].toUpperCase(), event: l.event, direction: l.direction, published: new Date(n.created_at) });
  }
  console.log(`${events.length} distinct events`);

  const from = new Date(Date.now() - (DAYS + 35) * 86400_000).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  const cal = await sessions(from, to);
  const tickers = [...new Set(events.map((e) => e.ticker)), "SPY"];
  const bars = await alpaca.bars({ symbols: tickers, timeframe: "1Day", start: from });
  const byDate = (b: Bar[] | undefined) => new Map((b ?? []).map((x) => [x.t.slice(0, 10), x]));
  const spy = byDate(bars.SPY);

  const results = new Map<EventType, { r1: number[]; r2: number[]; r3: number[] }>();
  for (const e of events) {
    const tb = bars[e.ticker];
    const t = byDate(tb);
    // First session the system could act in, and the entry price it would get.
    const sIdx = cal.findIndex((s) => s.close > e.published);
    if (sIdx < 0 || sIdx + 2 >= cal.length) continue;
    const s0 = cal[sIdx];
    const beforeOpen = e.published < s0.open;
    const d = [cal[sIdx].date, cal[sIdx + 1].date, cal[sIdx + 2].date];
    const b0 = t.get(d[0]);
    const q0 = spy.get(d[0]);
    if (!b0 || !q0) continue;
    // Liquidity filter: the same rules the live system uses.
    const hist = (tb ?? []).filter((x) => x.t.slice(0, 10) < d[0]).slice(-20);
    const avgVol = hist.length ? toConsolidatedVolume(hist.reduce((a, x) => a + x.v, 0) / hist.length) : 0;
    if (b0.o < 5 || avgVol < 1_000_000) continue;
    const entry = beforeOpen ? b0.o : b0.c; // news during the session: assume entry at that day's close (conservative)
    const spyEntry = beforeOpen ? q0.o : q0.c;
    const rets = d.map((date) => {
      const b = t.get(date);
      const q = spy.get(date);
      return b && q ? (b.c / entry - 1) * 100 - (q.c / spyEntry - 1) * 100 : null;
    });
    if (rets.some((r) => r === null)) continue;
    const sign = e.direction === "negative" ? -1 : 1; // negative events: measure the fall as a positive number
    const r = results.get(e.event) ?? { r1: [], r2: [], r3: [] };
    r.r1.push(rets[0]! * sign);
    r.r2.push(rets[1]! * sign);
    r.r3.push(rets[2]! * sign);
    results.set(e.event, r);
  }

  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  console.log("\nevent type            n    1d      2d      3d    beat SPY   impact");
  for (const [event, r] of results) {
    const n = r.r3.length;
    const a1 = avg(r.r1), a2 = avg(r.r2), a3 = avg(r.r3);
    const beat = r.r3.filter((x) => x > 0).length / n;
    const buyable = BUYABLE_EVENTS.includes(event);
    const impact = buyable ? impactFromStudy(a3) : 0;
    console.log(
      `${event.padEnd(20)} ${String(n).padStart(4)} ${a1.toFixed(2).padStart(6)}% ${a2.toFixed(2).padStart(6)}% ${a3.toFixed(2).padStart(6)}%   ${(beat * 100).toFixed(0).padStart(4)}%   ${n >= 30 && buyable ? impact.toFixed(2) : "(kept)"}`,
    );
    if (DRY) continue;
    if (n >= 30 && buyable) {
      await sql`UPDATE event_stats SET n_events = ${n}, avg_extra_ret_1d = ${a1}, avg_extra_ret_2d = ${a2}, avg_extra_ret_3d = ${a3},
                beat_spy_rate = ${beat}, base_impact = ${impact}, updated_at = now() WHERE event_type = ${event}`;
    } else {
      await sql`UPDATE event_stats SET n_events = ${n}, avg_extra_ret_1d = ${a1}, avg_extra_ret_2d = ${a2}, avg_extra_ret_3d = ${a3},
                beat_spy_rate = ${beat}, updated_at = now() WHERE event_type = ${event}`;
    }
  }
  console.log(DRY ? "\n(dry run: nothing written)" : "\nevent_stats updated. Types with fewer than 30 events keep their starting impact.");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
