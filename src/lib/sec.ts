// SEC EDGAR client: latest 8-K and Form 4 filings. EDGAR requires a descriptive User-Agent
// (name + contact email) on every request and allows at most 10 requests/second.

import { XMLParser } from "fast-xml-parser";
import { env } from "./env";

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text" });
let lastCall = 0;

async function secFetch(url: string): Promise<string> {
  const wait = lastCall + 125 - Date.now(); // stay well under 10 req/s
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const res = await fetch(url, {
    headers: { "User-Agent": env.secUserAgent(), "Accept-Encoding": "gzip, deflate" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`SEC ${url} → ${res.status}`);
  return res.text();
}

export interface LatestFiling {
  accession: string; // 0000123456-26-000123
  cik: string; // zero-padded 10 digits
  companyName: string;
  formType: string;
  role: string; // Filer | Issuer | Reporting
  indexUrl: string;
  updated: string;
  summaryText: string;
}

/** Latest filings feed (newest first) for one form type, e.g. "8-K" or "4". */
export async function latestFilings(formType: string, count = 100): Promise<LatestFiling[]> {
  const url = `https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=${encodeURIComponent(formType)}&company=&dateb=&owner=include&start=0&count=${count}&output=atom`;
  const doc = xml.parse(await secFetch(url));
  const entries = doc?.feed?.entry ? (Array.isArray(doc.feed.entry) ? doc.feed.entry : [doc.feed.entry]) : [];
  const out: LatestFiling[] = [];
  for (const e of entries) {
    const title: string = typeof e.title === "string" ? e.title : e.title?.["#text"] ?? "";
    const m = title.match(/^(\S+)\s+-\s+(.*)\s+\((\d{10})\)\s+\((\w+)\)/);
    const id: string = typeof e.id === "string" ? e.id : "";
    const acc = id.match(/accession-number=([\d-]+)/)?.[1];
    const link = Array.isArray(e.link) ? e.link[0] : e.link;
    if (!m || !acc) continue;
    const summary = typeof e.summary === "string" ? e.summary : e.summary?.["#text"] ?? "";
    out.push({
      accession: acc,
      formType: m[1],
      companyName: m[2].trim(),
      cik: m[3],
      role: m[4],
      indexUrl: link?.["@_href"] ?? "",
      updated: e.updated,
      summaryText: stripHtml(summary),
    });
  }
  return out;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#8217;|&rsquo;/gi, "'")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&#\d+;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** 8-K item numbers mentioned in text, e.g. ["2.02", "9.01"]. */
export function itemCodes(text: string): string[] {
  const codes = new Set<string>();
  for (const m of text.matchAll(/Item\s+(\d\.\d\d)/gi)) codes.add(m[1]);
  return [...codes].sort();
}

function folder(cik: string, accession: string) {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}`;
}

async function filingFiles(cik: string, accession: string): Promise<{ name: string; size: number }[]> {
  const j = JSON.parse(await secFetch(`${folder(cik, accession)}/index.json`));
  const items = j?.directory?.item ?? [];
  return items.map((i: { name: string; size: string }) => ({ name: i.name, size: Number(i.size) || 0 }));
}

/**
 * Text of an 8-K: the main document plus any EX-99 exhibits (where the press release with the
 * numbers usually is). Capped so one filing can't dominate a run's cost.
 */
export async function eightKText(cik: string, accession: string, maxChars = 30_000): Promise<{ text: string; mainUrl: string }> {
  const files = (await filingFiles(cik, accession)).filter((f) => /\.htm[l]?$/i.test(f.name) && !/index/i.test(f.name));
  const exhibits = files.filter((f) => /ex-?99/i.test(f.name));
  const main = files.filter((f) => !/ex-?\d/i.test(f.name)).sort((a, b) => b.size - a.size)[0];
  const ordered = [main, ...exhibits].filter(Boolean) as { name: string }[];
  let text = "";
  for (const f of ordered) {
    if (text.length >= maxChars) break;
    const t = stripHtml(await secFetch(`${folder(cik, accession)}/${f.name}`));
    text += `\n\n=== ${f.name} ===\n${t}`;
  }
  return { text: text.slice(0, maxChars), mainUrl: main ? `${folder(cik, accession)}/${main.name}` : `${folder(cik, accession)}/` };
}

export interface InsiderBuy {
  ticker: string;
  owner: string;
  title: string;
  isOfficer: boolean;
  isDirector: boolean;
  isCeoOrCfo: boolean;
  shares: number;
  value: number; // USD, open-market purchases (code P) only
  avgPrice: number;
  date: string;
}

const arr = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const val = (v: any): any => (v && typeof v === "object" && "value" in v ? v.value : v);

/** Parses a Form 4 and returns open-market purchases (transaction code P), or null if none. */
export async function form4Purchases(cik: string, accession: string): Promise<{ buy: InsiderBuy | null; url: string }> {
  const files = await filingFiles(cik, accession);
  const x = files.find((f) => /\.xml$/i.test(f.name) && !/^R\d|FilingSummary/i.test(f.name));
  const url = `${folder(cik, accession)}/`;
  if (!x) return { buy: null, url };
  const doc = xml.parse(await secFetch(`${folder(cik, accession)}/${x.name}`))?.ownershipDocument;
  if (!doc) return { buy: null, url };
  const ticker = String(val(doc.issuer?.issuerTradingSymbol) ?? "").trim().toUpperCase();
  const owners = arr(doc.reportingOwner);
  const rel = owners[0]?.reportingOwnerRelationship ?? {};
  const title = String(val(rel.officerTitle) ?? "").trim();
  const truthy = (v: any) => ["1", "true"].includes(String(val(v)).toLowerCase());
  let shares = 0;
  let value = 0;
  let date = "";
  for (const t of arr(doc.nonDerivativeTable?.nonDerivativeTransaction)) {
    const code = String(val(t.transactionCoding?.transactionCode) ?? "");
    const ad = String(val(t.transactionAmounts?.transactionAcquiredDisposedCode) ?? "");
    if (code !== "P" || ad !== "A") continue;
    const s = Number(val(t.transactionAmounts?.transactionShares)) || 0;
    const p = Number(val(t.transactionAmounts?.transactionPricePerShare)) || 0;
    shares += s;
    value += s * p;
    date = String(val(t.transactionDate) ?? date);
  }
  if (!ticker || shares <= 0) return { buy: null, url };
  return {
    url,
    buy: {
      ticker,
      owner: owners.map((o: any) => String(val(o.reportingOwnerId?.rptOwnerName) ?? "")).join(", "),
      title,
      isOfficer: truthy(rel.isOfficer),
      isDirector: truthy(rel.isDirector),
      isCeoOrCfo: /chief executive|\bceo\b|chief financial|\bcfo\b/i.test(title),
      shares,
      value: Math.round(value),
      avgPrice: shares ? value / shares : 0,
      date,
    },
  };
}

/** CIK → ticker map from SEC's company_tickers.json. */
export async function companyTickers(): Promise<{ cik: string; ticker: string; name: string }[]> {
  const j = JSON.parse(await secFetch("https://www.sec.gov/files/company_tickers.json"));
  return Object.values(j as Record<string, { cik_str: number; ticker: string; title: string }>).map((r) => ({
    cik: String(r.cik_str).padStart(10, "0"),
    ticker: r.ticker.toUpperCase(),
    name: r.title,
  }));
}
