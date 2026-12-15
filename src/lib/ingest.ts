// News collection: Alpaca (Benzinga) news, SEC 8-K filings, SEC Form 4 insider purchases.

import { alpaca } from "./alpaca";
import { sql } from "./db";
import { companyTickers, form4Purchases, itemCodes, latestFilings, stripHtml } from "./sec";
import type { SourceKind } from "./config";

/** 8-K items worth reading. Others (e.g. 9.01 exhibits only, 5.07 vote results) are skipped. */
const INTERESTING_ITEMS = new Set(["1.01", "1.03", "2.02", "3.01", "4.02", "5.02", "7.01", "8.01"]);

/** Classifies an Alpaca/Benzinga item by what kind of source it is. Gemini may refine this later. */
export function sourceKindOf(headline: string, body: string, author: string): SourceKind {
  const h = headline.toLowerCase();
  const b = body.slice(0, 3000).toLowerCase();
  if (/\b(prnewswire|globenewswire|business wire|businesswire|accesswire|newsfile)\b/.test(b) || /press release/i.test(author))
    return "press_release";
  if (/\b(upgrade[sd]?|downgrade[sd]?|price target|initiates coverage|maintains .* rating|raises pt|lowers pt)\b/.test(h))
    return "analyst";
  if (/\b(rumou?r|reportedly|sources say|people familiar|according to sources|said to be|in talks)\b/.test(h))
    return "rumor";
  return "benzinga_article";
}

/** Headlines that are market recaps or lists, not company events. Skipped before any AI call. */
export function isNoise(headline: string, tickers: string[]): boolean {
  if (tickers.length > 5) return true;
  return /(stocks? (moving|to watch|that are)|movers|market (update|wrap|recap)|options activity|unusual options|whale|short interest|technical analysis|52-week|earnings preview|ahead of (its )?earnings|what to expect|price prediction|is it time to buy|top \d+ |\bETFs?\b|crypto|bitcoin|here's why|why .* (shares|stock) (is|are) (trading|moving)|pre-?market (session|movers)|mid-?day|after-?hours movers)/i.test(
    headline,
  );
}

async function upsertNews(n: {
  id: string;
  source: string;
  sourceKind: SourceKind;
  url: string;
  headline: string;
  summary: string | null;
  body: string | null;
  publishedAt: string;
  tickers: string[];
  formType?: string | null;
  itemCodes?: string[];
  insider?: unknown;
  processed?: boolean;
}): Promise<boolean> {
  const r = await sql`INSERT INTO news_items (id, source, source_kind, url, headline, summary, body, published_at, tickers, form_type, item_codes, insider, processed)
    VALUES (${n.id}, ${n.source}, ${n.sourceKind}, ${n.url}, ${n.headline}, ${n.summary}, ${n.body}, ${n.publishedAt}, ${n.tickers},
            ${n.formType ?? null}, ${n.itemCodes ?? []}, ${n.insider ? JSON.stringify(n.insider) : null}, ${n.processed ?? false})
    ON CONFLICT (id) DO NOTHING RETURNING id`;
  return r.length > 0;
}

export async function ingestAlpacaNews(sinceHours = 6): Promise<number> {
  const start = new Date(Date.now() - sinceHours * 3600_000).toISOString();
  const items = await alpaca.news({ start, limit: 50, maxPages: 10 });
  let added = 0;
  for (const it of items) {
    if (!it.url || !it.symbols?.length) continue;
    const body = stripHtml(it.content || "").slice(0, 12_000);
    const noise = isNoise(it.headline, it.symbols);
    const ok = await upsertNews({
      id: `alpaca:${it.id}`,
      source: it.source || "benzinga",
      sourceKind: sourceKindOf(it.headline, body, it.author || ""),
      url: it.url,
      headline: it.headline,
      summary: it.summary || null,
      body,
      publishedAt: it.created_at,
      tickers: it.symbols.map((s) => s.toUpperCase()),
      processed: noise, // noise is stored for the record but never scored
    });
    if (ok) added++;
  }
  return added;
}

async function tickerForCik(cik: string): Promise<string | null> {
  const r = await sql`SELECT ticker FROM cik_tickers WHERE cik = ${cik} LIMIT 1`;
  return r[0]?.ticker ?? null;
}

export async function refreshCikTickers(force = false): Promise<number> {
  if (!force) {
    const r = await sql`SELECT count(*)::int AS n FROM cik_tickers`;
    if (r[0].n > 1000) return 0;
  }
  const rows = await companyTickers();
  // Several share classes can share a CIK; keep the first (usually the main listing).
  const seen = new Set<string>();
  const uniq = rows.filter((r) => (seen.has(r.cik) ? false : (seen.add(r.cik), true)));
  for (let i = 0; i < uniq.length; i += 500) {
    const chunk = uniq.slice(i, i + 500);
    await sql`INSERT INTO cik_tickers (cik, ticker, name)
              SELECT * FROM unnest(${chunk.map((c) => c.cik)}::text[], ${chunk.map((c) => c.ticker)}::text[], ${chunk.map((c) => c.name)}::text[])
              ON CONFLICT (cik) DO UPDATE SET ticker = EXCLUDED.ticker, name = EXCLUDED.name`;
  }
  return uniq.length;
}

async function seen(accession: string): Promise<boolean> {
  const r = await sql`INSERT INTO seen_filings (accession) VALUES (${accession}) ON CONFLICT DO NOTHING RETURNING accession`;
  return r.length === 0;
}

export async function ingestSec8K(): Promise<number> {
  const filings = await latestFilings("8-K", 100);
  let added = 0;
  for (const f of filings) {
    if (f.formType !== "8-K" || f.role !== "Filer") continue;
    if (await seen(f.accession)) continue;
    const ticker = await tickerForCik(f.cik);
    if (!ticker) continue;
    const codes = itemCodes(f.summaryText);
    if (!codes.some((c) => INTERESTING_ITEMS.has(c))) continue;
    const ok = await upsertNews({
      id: `sec:${f.accession}`,
      source: "sec",
      sourceKind: "sec_8k",
      url: f.indexUrl,
      headline: `${f.companyName} 8-K: items ${codes.join(", ")}`,
      summary: f.summaryText.slice(0, 500),
      body: null, // fetched at scoring time, only for items that survive the filters
      publishedAt: f.updated,
      tickers: [ticker],
      formType: "8-K",
      itemCodes: codes,
    });
    if (ok) added++;
  }
  return added;
}

/** Open-market insider purchases worth at least this much (or any CEO/CFO purchase) are stored. */
const MIN_INSIDER_BUY_USD = 100_000;

export async function ingestForm4(): Promise<number> {
  const filings = await latestFilings("4", 100);
  let added = 0;
  for (const f of filings) {
    if (f.role !== "Issuer") continue;
    if (await seen(f.accession)) continue;
    let parsed;
    try {
      parsed = await form4Purchases(f.cik, f.accession);
    } catch {
      continue;
    }
    const b = parsed.buy;
    if (!b) continue;
    if (b.value < MIN_INSIDER_BUY_USD && !b.isCeoOrCfo) continue;
    const role = b.title || (b.isDirector ? "Director" : b.isOfficer ? "Officer" : "Insider");
    const ok = await upsertNews({
      id: `sec:${f.accession}`,
      source: "sec",
      sourceKind: "sec_form4",
      url: f.indexUrl || parsed.url,
      headline: `${b.owner} (${role}) bought ${Math.round(b.shares).toLocaleString()} ${b.ticker} shares (~$${Math.round(b.value).toLocaleString()}) on the open market`,
      summary: `Form 4: open-market purchase at about $${b.avgPrice.toFixed(2)} per share on ${b.date}.`,
      body: null,
      publishedAt: f.updated,
      tickers: [b.ticker],
      formType: "4",
      insider: b,
    });
    if (ok) added++;
  }
  return added;
}

export async function ingestAll(sinceHours = 6) {
  const out = { alpaca: 0, sec8k: 0, form4: 0, errors: [] as string[] };
  const tasks: [keyof typeof out, () => Promise<number>][] = [
    ["alpaca", () => ingestAlpacaNews(sinceHours)],
    ["sec8k", ingestSec8K],
    ["form4", ingestForm4],
  ];
  for (const [k, fn] of tasks) {
    try {
      (out as any)[k] = await fn();
    } catch (e) {
      out.errors.push(`${k}: ${(e as Error).message}`);
    }
  }
  return out;
}
