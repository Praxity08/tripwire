// Report email fixtures, ported from the design handoff's sample data (generator/data.py).
// Made-up trades; news links are example.com placeholders.
import type { ReportView } from "../src/lib/report-email";

const news = (slug: string) => `https://example.com/news/${slug}`;
const PLAN = { threshold: 0.11, stopPct: 4, takeProfitPct: 6, maxPct: 10, maxHoldDays: 3 };
const base = {
  generated: "16:30 IST",
  dashboardUrl: "https://tripwire-blue.vercel.app",
  plan: PLAN,
  standing: [] as string[],
};

export const BUSY: ReportView = {
  ...base,
  kind: "normal",
  date: "Wed 16 Dec",
  subject: "Tripwire daily report · Wed 16 Dec",
  session: "Tue 15 Dec session (20:00–02:30 IST)",
  portfolio: { value: 100842.6, ret: 0.84, start: 100000, spy: 0.31, cash: 62592, cashPct: 62.1, open: 7, completed: 12, winners: 7, realised: 758.6, target: 20 },
  bought: [
    { ticker: "DRI", company: "Darden Restaurants", qty: 42, pct: 8.6, price: 206.1, event: "Earnings results", source: "Company press release", score: 0.38, reason: "Quarterly earnings of $2.03 a share beat the $1.97 expected, and same-restaurant sales rose 4.2%. The full-year outlook was confirmed.", url: news("dri-q2-results") },
    { ticker: "FDX", company: "FedEx", qty: 22, pct: 6.0, price: 274.3, event: "Earnings results", source: "SEC 8-K filing", score: 0.33, reason: "Quarterly earnings beat expectations by about 9% and the company raised its full-year profit forecast.", url: news("fdx-q2-results") },
    { ticker: "NVAX", company: "Novavax", qty: 640, pct: 5.1, price: 8.02, event: "FDA approval / trial success", source: "SEC 8-K filing", score: 0.29, reason: "A late-stage trial met its main goal. The company confirmed it in an 8-K within 40 minutes of the press release.", url: news("nvax-phase3") },
    { ticker: "AVAV", company: "AeroVironment", qty: 25, pct: 5.2, price: 208.4, event: "Contract win", source: "SEC 8-K filing", score: 0.24, reason: "Won a US Army drone contract, confirmed in an 8-K rather than a press release alone.", url: news("avav-army-contract") },
    { ticker: "KTOS", company: "Kratos Defense", qty: 160, pct: 4.1, price: 25.7, event: "Contract win", source: "Benzinga news article", score: 0.21, reason: "Awarded a Navy target-drone contract. Two separate sources reported it within the hour.", url: news("ktos-navy-award") },
    { ticker: "SRPT", company: "Sarepta Therapeutics", qty: 40, pct: 4.4, price: 110.2, event: "FDA approval / trial success", source: "Company press release", score: 0.19, reason: "The FDA approved a wider label for its gene therapy. The share price had not moved yet when the news came out.", url: news("srpt-label") },
    { ticker: "GIS", company: "General Mills", qty: 70, pct: 4.6, price: 65.9, event: "Earnings results", source: "Company press release", score: 0.17, reason: "Quarterly sales beat expectations, but only narrowly, so the score was modest and the position is small.", url: news("gis-q2-results") },
  ],
  sold: [
    { ticker: "ACMR", company: "ACM Research", qty: 210, price: 32.42, ret: 6.12, pnl: 392.7, vs: 5.9, exit: "Take-profit hit", url: news("acmr-q3-results") },
    { ticker: "WGO", company: "Winnebago Industries", qty: 60, price: 35.09, ret: 6.01, pnl: 119.4, vs: 5.8, exit: "Take-profit hit", url: news("wgo-results") },
    { ticker: "HEI", company: "HEICO", qty: 22, price: 237.9, ret: 0.72, pnl: 37.4, vs: 0.5, exit: "Negative news", url: news("hei-downgrade") },
    { ticker: "OXY", company: "Occidental Petroleum", qty: 110, price: 46.88, ret: -0.89, pnl: -46.2, vs: -1.1, exit: "Rule change from Karthik", url: news("oxy-contract") },
    { ticker: "PAYX", company: "Paychex", qty: 40, price: 139.15, ret: -4.0, pnl: -232.0, vs: -4.2, exit: "Stop-loss hit", url: news("payx-results") },
  ],
  open: [
    { ticker: "AVAV", qty: 25, ret: 1.39, day: 2, sellBy: "Fri 18 Dec at 01:45 IST", endOfPilot: false, stop: 200.06, target: 220.9 },
    { ticker: "KTOS", qty: 160, ret: 1.36, day: 2, sellBy: "Fri 18 Dec at 01:45 IST", endOfPilot: false, stop: 24.67, target: 27.24 },
    { ticker: "NVAX", qty: 640, ret: 1.0, day: 2, sellBy: "Fri 18 Dec at 01:45 IST", endOfPilot: false, stop: 7.7, target: 8.5 },
    { ticker: "FDX", qty: 22, ret: 0.66, day: 2, sellBy: "Fri 18 Dec at 01:45 IST", endOfPilot: false, stop: 263.33, target: 290.76 },
    { ticker: "DRI", qty: 42, ret: -0.56, day: 2, sellBy: "Fri 18 Dec at 01:45 IST", endOfPilot: false, stop: 197.86, target: 218.47 },
    { ticker: "GIS", qty: 70, ret: -0.76, day: 2, sellBy: "Fri 18 Dec at 01:45 IST", endOfPilot: false, stop: 63.26, target: 69.85 },
    { ticker: "SRPT", qty: 40, ret: -1.18, day: 2, sellBy: "Fri 18 Dec at 01:45 IST", endOfPilot: false, stop: 105.79, target: 116.81 },
  ],
  why: null,
  notes: [{ kind: "warn", title: "Fed interest-rate decision", body: "Thu 17 Dec, 00:30 IST. New positions are capped around the announcement." }],
  candidates: [
    { ticker: "MU", event: "Earnings results", score: 0.27, headline: "Micron reports record first-quarter revenue, beats estimates" },
    { ticker: "KMX", event: "Earnings results", score: 0.16, headline: "CarMax third-quarter results top expectations" },
    { ticker: "RTX", event: "Contract win", score: 0.14, headline: "RTX awarded Army contract for Patriot interceptors" },
  ],
  ruleChanges: [["Tue 15 Dec, 10:12", "Exclude the Energy sector (rule v2, from Karthik’s email)"]],
  excluded: "Energy sector. No individual stocks.",
  emails: [
    { from: "Karthik (investment head)", subject: "Change: no energy stocks", cls: "rule_change", trusted: true, action: "Applied: excluded the Energy sector (rule v2). Reply sent." },
    { from: "Unknown sender", subject: "Hot stock tips for this week", cls: "untrusted", trusted: false, action: "Ignored: sender is not on the trusted list." },
  ],
  learned: [
    { parameter: "Source trust: company press release", old: "1.00", next: "0.95", reason: "1 win and 2 losses in closed trades." },
    { parameter: "impact:contract_win", old: "0.70", next: "0.74", reason: "2 live trades averaged 4.93 pts vs SPY." },
  ],
  lessons: [
    "Contract wins announced by press release alone have not moved prices; wait for an 8-K or a second source.",
    "Earnings beats that come with a lowered forecast have faded within a day; weigh the forecast more than the beat.",
  ],
  cost: { day: 0.31, total: 1.25 },
};

export const QUIET: ReportView = {
  ...base,
  kind: "normal",
  date: "Tue 15 Dec",
  subject: "Tripwire daily report · Tue 15 Dec",
  session: "Mon 14 Dec session (20:00–02:30 IST)",
  portfolio: { value: 100000, ret: 0, start: 100000, spy: 0.21, cash: 100000, cashPct: 100, open: 0, completed: 0, winners: 0, realised: 0, target: 20 },
  bought: [],
  sold: [],
  open: [],
  why: {
    read: 186,
    scored: 52,
    reasons: [
      ["Score below threshold 0.11 (highest 0.07)", 38],
      ["Average volume below 1,000,000", 9],
      ["Price below $5", 3],
      ["Excluded sector (Energy)", 2],
    ],
  },
  notes: [],
  candidates: [],
  ruleChanges: [],
  excluded: "None.",
  emails: [],
  learned: [],
  lessons: [],
  cost: { day: 0.18, total: 0.29 },
};

export const FIRST: ReportView = {
  ...base,
  kind: "first",
  date: "Mon 14 Dec",
  subject: "Tripwire daily report · Mon 14 Dec",
  session: null,
  portfolio: { value: 100000, ret: 0, start: 100000, spy: 0, cash: 100000, cashPct: 100, open: 0, completed: 0, winners: 0, realised: 0, target: 20 },
  bought: [],
  sold: [],
  open: [],
  why: { first: true },
  notes: [{ kind: "info", title: "First day of the pilot", body: "News scanning starts at 18:00 IST and the US market opens at 20:00 IST." }],
  candidates: [],
  ruleChanges: [["Mon 14 Dec, 18:00", "Original pilot rules (v1)"]],
  excluded: "None.",
  emails: [],
  learned: [],
  lessons: [],
  cost: { day: 0, total: 0 },
};

export const LAST: ReportView = {
  ...base,
  kind: "last",
  date: "Fri 18 Dec",
  subject: "Tripwire daily report · Fri 18 Dec",
  session: "Thu 17 Dec session (20:00–02:30 IST)",
  portfolio: { value: 101126.4, ret: 1.13, start: 100000, spy: 0.52, cash: 88809.2, cashPct: 87.8, open: 3, completed: 19, winners: 11, realised: 1048.9, target: 20 },
  bought: [
    { ticker: "MU", company: "Micron Technology", qty: 30, pct: 3.0, price: 101.4, event: "Earnings results", source: "SEC 8-K filing", score: 0.24, reason: "Record quarterly revenue, about 6% above expectations, confirmed in an 8-K. Sized small because the pilot ends tonight.", url: news("mu-q1-results") },
  ],
  sold: [
    { ticker: "FDX", company: "FedEx", qty: 22, price: 290.81, ret: 6.02, pnl: 363.22, vs: 5.7, exit: "Take-profit hit", url: news("fdx-q2-results") },
    { ticker: "DRI", company: "Darden Restaurants", qty: 42, price: 208.37, ret: 1.1, pnl: 95.34, vs: 0.8, exit: "3-day limit", url: news("dri-q2-results") },
    { ticker: "SRPT", company: "Sarepta Therapeutics", qty: 40, price: 108.11, ret: -1.9, pnl: -83.6, vs: -2.3, exit: "Negative news", url: news("srpt-label") },
    { ticker: "KTOS", company: "Kratos Defense", qty: 160, price: 24.67, ret: -4.01, pnl: -164.8, vs: -4.3, exit: "Stop-loss hit", url: news("ktos-navy-award") },
  ],
  open: [
    { ticker: "MU", qty: 30, ret: 0.59, day: 2, sellBy: "Sat 19 Dec at 01:45 IST", endOfPilot: true, stop: 97.34, target: 107.48 },
    { ticker: "RTX", qty: 40, ret: 1.84, day: 3, sellBy: "Sat 19 Dec at 01:45 IST", endOfPilot: true, stop: 116.06, target: 128.15 },
    { ticker: "KMX", qty: 55, ret: -0.42, day: 3, sellBy: "Sat 19 Dec at 01:45 IST", endOfPilot: true, stop: 75.94, target: 83.85 },
  ],
  why: null,
  notes: [{ kind: "warn", title: "Last day of the pilot: no new buys", body: "The 3 open positions are sold before the close, by Sat 19 Dec at 01:45 IST." }],
  candidates: null,
  ruleChanges: [
    ["Tue 15 Dec, 10:12", "Exclude the Energy sector (rule v2, from Karthik’s email)"],
    ["Thu 17 Dec, 11:05", "Exclude the Airlines sector (rule v3, from Karthik’s email)"],
  ],
  excluded: "Energy and Airlines sectors. No individual stocks.",
  emails: [
    { from: "Karthik (investment head)", subject: "No airlines for the rest of the pilot", cls: "rule_change", trusted: true, action: "Applied: excluded the Airlines sector (rule v3). Reply sent." },
    { from: "Karthik (investment head)", subject: "How did FDX do?", cls: "question", trusted: true, action: "Answered by reply. No rule change." },
  ],
  learned: [{ parameter: "Score threshold", old: "0.12", next: "0.11", reason: "Signals scored 0.11–0.12 this week averaged +1.8 pts vs SPY over 3 days." }],
  lessons: ["Contract wins announced by press release alone have not moved prices; wait for an 8-K or a second source."],
  cost: { day: 0.29, total: 1.84 },
};

/** The brief's maximum: 8 bought, 8 sold, 12 open, long reasons. */
export function maxCase(): ReportView {
  const long = "Quarterly earnings beat the estimate by a wide margin and the company raised its full-year outlook, which analysts had not expected; the 8-K confirmed the numbers and the stock had barely moved when the news was read, leaving plenty of room.";
  const b = Array.from({ length: 8 }, (_, i) => ({ ...BUSY.bought[i % BUSY.bought.length], ticker: `BUY${i}`, reason: long }));
  const s = Array.from({ length: 8 }, (_, i) => ({ ...BUSY.sold[i % BUSY.sold.length], ticker: `SLD${i}` }));
  const o = Array.from({ length: 12 }, (_, i) => ({ ...BUSY.open[i % BUSY.open.length], ticker: `OPN${i}` }));
  const c = Array.from({ length: 5 }, (_, i) => ({ ...BUSY.candidates![i % 3], ticker: `CAN${i}` }));
  return { ...BUSY, bought: b, sold: s, open: o, candidates: c, lessons: [...BUSY.lessons, ...BUSY.lessons, long] };
}
