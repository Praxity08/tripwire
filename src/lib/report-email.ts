// Renders the daily report email: Gmail-safe HTML (inline styles, presentation tables, inline-block
// tiles that stack on a phone, no <style>, no images, no flex/grid) and a plain-text copy in the same
// order. Pure: report.ts loads the data and passes a ReportView. Ported from the design handoff's
// generator (tripwire-handoff/email/reference/generator/build.py); every piece of data text is escaped.

// ---- tokens (dashboard, light) -------------------------------------------
const PAGE = "#f3f4f7", SURF = "#ffffff", SURF2 = "#f4f5f8", LINE = "#e6e8ee";
const INK = "#10131b", INK2 = "#4e5568", INK3 = "#626a7e";
const BRAND = "#c2255c", LINK = "#1d5bc8";
const GOOD = "#127a38", CRIT = "#c9302f", WARN = "#8f5d00";
const GOODT = "#e7f2eb", CRITT = "#fae9e9", WARNT = "#fdf1d6";
const S1 = "#2563d6", S2 = "#e0661c";
const SANS = "Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const HEAD = "'Space Grotesk',Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const MONO = "'JetBrains Mono',Menlo,Consolas,monospace";

// ---- view model -------------------------------------------------------------
export interface BoughtRow {
  ticker: string;
  company: string | null;
  qty: number;
  pct: number;
  price: number | null; // null while the order is pending
  event: string;
  source: string;
  score: number;
  reason: string;
  url: string;
}
export interface SoldRow {
  ticker: string;
  company: string | null;
  qty: number;
  price: number;
  ret: number;
  pnl: number;
  vs: number | null; // percentage points vs SPY
  exit: string;
  url: string;
}
export interface OpenRow {
  ticker: string;
  qty: number;
  ret: number | null;
  day: number;
  sellBy: string; // "Fri 18 Dec at 01:45 IST"
  endOfPilot: boolean;
  stop: number;
  target: number;
}
export interface Candidate {
  ticker: string;
  event: string;
  score: number;
  headline: string;
}
export interface ReportView {
  kind: "normal" | "first" | "last";
  date: string; // "Wed 16 Dec"
  subject: string;
  generated: string; // "19:00 IST"
  session: string | null; // "Tue 15 Dec session (20:00–02:30 IST)"
  dashboardUrl: string;
  portfolio: {
    value: number;
    ret: number;
    start: number;
    spy: number | null;
    cash: number;
    cashPct: number;
    open: number;
    completed: number;
    winners: number;
    realised: number;
    target: number;
  };
  bought: BoughtRow[];
  sold: SoldRow[];
  open: OpenRow[];
  why: null | { first: true } | { first?: false; read: number; scored: number; reasons: [string, number][] };
  notes: { kind: "warn" | "info"; title: string; body: string }[];
  candidates: Candidate[] | null; // null = no new buys today (last pilot day)
  plan: { threshold: number; stopPct: number; takeProfitPct: number; maxPct: number; maxHoldDays: number };
  ruleChanges: [string, string][];
  standing: string[];
  excluded: string;
  emails: { from: string; subject: string; cls: string; trusted: boolean; action: string }[];
  learned: { parameter: string; old: string; next: string; reason: string }[];
  lessons: string[];
  cost: { day: number; total: number };
}

// ---- helpers ----------------------------------------------------------------
export const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : "");

const fmt = (v: number, dec = 2) => Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
const sgn = (v: number, dec = 2, unit = "%") => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(v, dec) + unit;
const money = (v: number, sign = false, dec = 2) => (sign ? (v > 0 ? "+" : v < 0 ? "−" : "") : "") + "$" + fmt(v, dec);
const col = (v: number) => (v > 0 ? GOOD : v < 0 ? CRIT : INK2);
const arrow = (v: number) => (v > 0 ? "▲" : v < 0 ? "▼" : "");

const T = (inner: string, style = "", pad = "") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;${style}"><tr><td${pad ? ` style="padding:${pad};"` : ""}>${inner}</td></tr></table>`;
const row = (...cells: string[]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells.join("")}</tr></table>`;
const td = (inner: string, style = "", attrs = "") => `<td style="${style}"${attrs}>${inner}</td>`;
const spacer = (h: number) => `<div style="height:${h}px;line-height:${h}px;font-size:0;">&nbsp;</div>`;

function chg(v: number | null, dec = 2, size = 14, unit = "%") {
  if (v === null || !Number.isFinite(v)) return `<span style="font-family:${MONO};font-weight:700;font-size:${size}px;color:${INK3};">—</span>`;
  const a = arrow(v);
  return `<span style="font-family:${MONO};font-weight:700;font-size:${size}px;color:${col(v)};white-space:nowrap;">${a ? a + " " : ""}${sgn(v, dec, unit)}</span>`;
}
function mchg(v: number, size = 12) {
  const a = arrow(v);
  return `<span style="font-family:${MONO};font-weight:700;font-size:${size}px;color:${col(v)};white-space:nowrap;">${a ? a + " " : ""}${money(v, true)}</span>`;
}
function chip(text: string, bg = SURF2, fg = INK2, mono = false, border?: string) {
  const b = border ? `border:1px solid ${border};` : "";
  return `<span style="display:inline-block;padding:3px 9px;border-radius:10px;background:${bg};${b}color:${fg};${mono ? `font-family:${MONO};` : ""}font-size:11.5px;line-height:16px;font-weight:600;white-space:nowrap;">${text}</span>`;
}
const kicker = (text: string, color = BRAND) =>
  `<div style="font-family:${MONO};font-size:11px;line-height:16px;letter-spacing:1px;text-transform:uppercase;color:${color};font-weight:600;">${text}</div>`;
function bar(pct: number, color: string, h = 8, track = LINE) {
  const p = Math.round(Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0)));
  const cs = `height:${h}px;line-height:${h}px;font-size:0;`;
  const cells =
    p <= 0
      ? `<td style="background:${track};${cs}border-radius:${h}px;">&nbsp;</td>`
      : p >= 100
        ? `<td style="background:${color};${cs}border-radius:${h}px;">&nbsp;</td>`
        : `<td width="${p}%" style="background:${color};${cs}border-radius:${h}px 0 0 ${h}px;">&nbsp;</td><td style="background:${track};${cs}border-radius:0 ${h}px ${h}px 0;">&nbsp;</td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells}</tr></table>`;
}
function link(text: string, href: string) {
  const u = safeUrl(href);
  return u ? `<a href="${esc(u)}" style="color:${LINK};text-decoration:underline;font-weight:600;">${text}&nbsp;→</a>` : "";
}
const label = (t: string) => `<div style="font-size:12px;line-height:16px;color:${INK2};font-weight:600;">${t}</div>`;
const big = (t: string, size = 24, color = INK) =>
  `<div style="font-family:${MONO};font-size:${size}px;line-height:${size + 6}px;font-weight:700;color:${color};letter-spacing:-0.5px;white-space:nowrap;">${t}</div>`;
const small = (t: string, color = INK2) => `<div style="font-size:12.5px;line-height:18px;color:${color};">${t}</div>`;
const mono = (t: string | number, color = INK, size = 13, weight = 600) =>
  `<span style="font-family:${MONO};font-size:${size}px;font-weight:${weight};color:${color};">${t}</span>`;
const num = (t: string, color = INK) => `<b style="color:${color};">${t}</b>`;
const p = (t: string, size = 14, color = INK, lh?: number) => `<div style="font-size:${size}px;line-height:${lh ?? Math.floor(size * 1.5)}px;color:${color};">${t}</div>`;
const divider = () => `<div style="height:1px;line-height:1px;font-size:0;background:${LINE};margin:14px 0;">&nbsp;</div>`;
const tickerLine = (ticker: string, rest: string, size = 16) =>
  mono(esc(ticker), INK, size, 700) + (rest ? `<span style="font-size:12.5px;color:${INK2};">&nbsp; ${rest}</span>` : "");

function section(title: string, inner: string, opts: { count?: string; kick?: string; empty?: string; name: string }) {
  const c = opts.count !== undefined ? `<td align="right" style="vertical-align:middle;">${chip(opts.count, SURF2, INK2, true)}</td>` : "";
  const k = opts.kick ? kicker(opts.kick, INK3) + spacer(4) : "";
  const head = row(
    td(k + `<div style="font-family:${HEAD};font-size:18px;line-height:24px;font-weight:700;color:${INK};letter-spacing:-0.2px;">${title}</div>`, "vertical-align:middle;"),
    c,
  );
  const body = inner || `<!-- if: ${opts.name}-empty --><div style="font-size:14px;line-height:21px;color:${INK2};">${opts.empty ?? ""}</div><!-- /if -->`;
  return `<!-- section: ${opts.name} -->` + T(head + spacer(14) + body, `background:${SURF};border:1px solid ${LINE};border-radius:20px;`, "20px 20px 22px 20px") + spacer(14);
}

/** Two-up tiles that stack to one column on a phone (inline-block hybrid). */
function tiles(items: string[], maxw = 304) {
  const out = items.map(
    (inner) =>
      `<div style="display:inline-block;vertical-align:top;width:100%;max-width:${maxw}px;text-align:left;"><div style="padding:5px;">` +
      T(inner, `background:${SURF2};border-radius:16px;`, "14px 16px") +
      "</div></div>",
  );
  return `<div style="font-size:0;line-height:0;margin:0 -5px;text-align:center;">${out.join("")}</div>`;
}

/** Two columns at every width (for small tiles). */
function grid2(items: string[]) {
  const rows: string[] = [];
  for (let i = 0; i < items.length; i += 2) {
    const cells = items
      .slice(i, i + 2)
      .map((it) => `<td width="50%" style="padding:4px;vertical-align:top;">` + T(it, `background:${SURF2};border-radius:14px;`, "12px 14px") + "</td>")
      .join("");
    rows.push(`<tr>${cells}</tr>`);
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -4px;">${rows.join("")}</table>`;
}

// ---- summary and preheader (HTML-safe strings) --------------------------------
export function summary(d: ReportView): string {
  const pf = d.portfolio;
  if (d.kind === "first") return `The pilot starts tonight. ${money(pf.start, false, 0)} of practice money, all in cash, and no trades yet.`;
  const perf = pf.ret > 0 ? `Up ${pf.ret.toFixed(2)}% since the start` : pf.ret < 0 ? `Down ${Math.abs(pf.ret).toFixed(2)}% since the start` : "Flat since the start";
  let vs = "";
  if (pf.spy !== null) {
    const ahead = pf.ret - pf.spy;
    vs = ahead > 0 ? `, ahead of the S&amp;P 500 (${sgn(pf.spy)})` : ahead < 0 ? `, behind the S&amp;P 500 (${sgn(pf.spy)})` : ", level with the S&amp;P 500";
  }
  const act =
    !d.bought.length && !d.sold.length
      ? "No trades in the last session: nothing cleared every rule."
      : `Bought ${d.bought.length} and sold ${d.sold.length} in the last session; ${d.open.length} open.`;
  const tail =
    d.kind === "last"
      ? ` ${pf.completed} of ${pf.target} trades complete, and the last ${d.open.length} close tonight.`
      : ` ${pf.completed} of ${pf.target} trades complete.`;
  return `${perf}${vs}. ${act}${tail}`;
}

export function preheader(d: ReportView): string {
  const pf = d.portfolio;
  if (d.kind === "first") return `Day 1 of the pilot: ${money(pf.start, false, 0)} in cash, news scanning from 18:00 IST.`;
  if (d.kind === "last")
    return `Last day: ${money(pf.value)} (${sgn(pf.ret)}). ${pf.completed + pf.open < pf.target ? `Catch-up buys up to ${pf.target} trades` : "No new buys"}; every position closes tonight.`;
  const vs = pf.spy !== null ? ` vs S&amp;P ${sgn(pf.spy)}` : "";
  return `${money(pf.value)} (${sgn(pf.ret)}${vs}) · bought ${d.bought.length}, sold ${d.sold.length}, ${d.open.length} open.`;
}

// ---- blocks -------------------------------------------------------------------
function header() {
  const mark =
    `<span style="font-family:${HEAD};font-size:22px;line-height:26px;font-weight:700;color:${INK};letter-spacing:-0.4px;">Tripwire</span>` +
    `<span style="font-family:${HEAD};font-size:22px;line-height:26px;font-weight:700;color:${BRAND};">.</span>`;
  const left = mark + `<div style="font-size:12px;line-height:16px;color:${INK2};">Anchorline Capital pilot</div>`;
  const right = chip("Paper account", SURF, INK, false, "#c9ccd6");
  return row(td(left, "vertical-align:middle;padding:4px 4px 0 4px;"), td(right, "vertical-align:middle;padding:4px 4px 0 4px;", ' align="right"')) + spacer(16);
}

function hero(d: ReportView) {
  const pf = d.portfolio;
  const gen = `Generated ${esc(d.generated)}` + (d.session ? ` · covers the ${esc(d.session)}` : "") + " · US market opens about 20:00 IST";
  const top =
    kicker(`Daily report · ${esc(d.date)}`) +
    spacer(8) +
    `<div style="font-family:${HEAD};font-size:22px;line-height:29px;font-weight:600;color:${INK};letter-spacing:-0.3px;">${summary(d)}</div>` +
    spacer(8) +
    small(gen, INK3);
  let vsbars = "";
  if (d.kind !== "first" && pf.spy !== null) {
    const mx = Math.max(Math.abs(pf.ret), Math.abs(pf.spy), 0.01);
    const line = (name: string, v: number, color: string) =>
      row(
        td(small(name, INK2), "width:64px;vertical-align:middle;"),
        td(bar((Math.abs(v) / mx) * 100, color, 6), "vertical-align:middle;"),
        td(chg(v, 2, 12), "width:74px;vertical-align:middle;", ' align="right"'),
      );
    vsbars = spacer(10) + line("Tripwire", pf.ret, S1) + spacer(4) + line("S&amp;P 500", pf.spy, S2);
  }
  const t1 = label("Portfolio value") + spacer(4) + big(money(pf.value)) + spacer(4) + small(`${chg(pf.ret, 2, 12)} since the start (${money(pf.start, false, 0)})`) + vsbars;
  const t2 =
    label("Cash") + spacer(4) + big(money(pf.cash)) + spacer(4) + small(`${pf.cashPct.toFixed(1)}% of the portfolio · never all invested`) + spacer(10) + bar(pf.cashPct, INK3, 6);
  const cells: string[] = [];
  for (let i = 0; i < pf.target; i++) {
    const isOpen = i >= pf.completed && i < pf.completed + pf.open;
    const c = i < pf.winners ? GOOD : i < pf.completed ? CRIT : isOpen ? "#ffffff" : LINE;
    const b = isOpen ? `border:1.5px solid ${INK3};` : "";
    cells.push(`<td style="width:5%;padding:0 1.5px;"><div style="height:10px;line-height:10px;font-size:0;border-radius:3px;background:${c};${b}">&nbsp;</div></td>`);
  }
  const losers = pf.completed - pf.winners;
  const prog =
    row(td(label("Pilot progress"), "vertical-align:bottom;"), td(mono(`${pf.completed} of ${pf.target} trades complete`, INK, 12), "vertical-align:bottom;", ' align="right"')) +
    spacer(8) +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells.join("")}</tr></table>` +
    spacer(8) +
    small(
      `<span style="color:${GOOD};font-weight:600;">■</span> ${pf.winners} won &nbsp; <span style="color:${CRIT};font-weight:600;">■</span> ${losers} lost &nbsp; ` +
        `<span style="color:${INK3};font-weight:600;">□</span> ${pf.open} open &nbsp;·&nbsp; realised P&amp;L ${mchg(pf.realised)}`,
    );
  const inner = top + spacer(18) + tiles([t1, t2]) + spacer(12) + T(prog, `background:${SURF2};border-radius:16px;`, "14px 16px");
  return "<!-- section: summary-and-portfolio -->" + T(inner, `background:${SURF};border:1px solid ${LINE};border-radius:20px;`, "22px 20px") + spacer(14);
}

function bought(d: ReportView) {
  if (!d.bought.length) return section("Bought", "", { count: "0", kick: "Last session", empty: "None.", name: "trades-bought" });
  const rows = d.bought.map((t, i) => {
    const top = row(
      td(tickerLine(t.ticker, esc(t.company ?? "")), "vertical-align:middle;"),
      td(chip(`Score ${t.score.toFixed(2)}`, SURF2, INK, true), "vertical-align:middle;", ' align="right"'),
    );
    const price = t.price === null ? num("pending") : num(money(t.price));
    const facts = small(`${num(String(t.qty))} shares at ${price} · ${num(t.pct.toFixed(1) + "%")} of the portfolio`);
    const tags = chip(esc(t.event)) + "&nbsp;" + chip(esc(t.source));
    const lk = link(/8-K/.test(t.source) ? "Read the 8-K filing" : "Read the news", t.url);
    const block = top + spacer(4) + facts + spacer(8) + tags + spacer(8) + p(esc(t.reason), 14, INK, 21) + (lk ? spacer(6) + p(lk, 13) : "");
    return (i === 0 ? "" : divider()) + "<!-- repeat: trade-bought -->" + block + "<!-- /repeat -->";
  });
  return section("Bought", rows.join(""), { count: String(d.bought.length), kick: "Last session", name: "trades-bought" });
}

function sold(d: ReportView) {
  if (!d.sold.length) return section("Sold", "", { count: "0", kick: "Last session", empty: "None.", name: "trades-sold" });
  const mx = Math.max(...d.sold.map((t) => Math.abs(t.ret)));
  const rows = d.sold.map((t, i) => {
    const c = col(t.ret);
    const top = row(td(tickerLine(t.ticker, esc(t.company ?? "")), "vertical-align:middle;"), td(chg(t.ret, 2, 16), "vertical-align:middle;", ' align="right"'));
    const b = bar((Math.abs(t.ret) / Math.max(mx, 8)) * 100, c, 5);
    const vs = t.vs === null ? "" : ` · vs S&amp;P ${num(sgn(t.vs, 1, " pts"), col(t.vs))}`;
    const facts = small(`${num(String(t.qty))} shares sold at ${num(money(t.price))} · P&amp;L ${num(money(t.pnl, true), col(t.pnl))}${vs}`);
    const block =
      top + spacer(6) + b + spacer(8) + facts + spacer(8) + row(td(chip(esc(t.exit), SURF2, INK), "vertical-align:middle;"), td(p(link("News", t.url), 13), "vertical-align:middle;", ' align="right"'));
    return (i === 0 ? "" : divider()) + "<!-- repeat: trade-sold -->" + block + "<!-- /repeat -->";
  });
  const total = d.sold.reduce((s, t) => s + t.pnl, 0);
  const foot = divider() + row(td(small("Realised in this session"), "vertical-align:middle;"), td(mono(money(total, true), col(total), 14, 700), "vertical-align:middle;", ' align="right"'));
  return section("Sold", rows.join("") + foot, { count: String(d.sold.length), kick: "Last session", name: "trades-sold" });
}

function timer(day: number, max: number) {
  const cells = Array.from({ length: max }, (_, k) => k + 1)
    .map((i) => `<td width="26" style="background:${i === day ? INK : i < day ? INK3 : LINE};height:6px;line-height:6px;font-size:0;border-radius:6px;">&nbsp;</td>`)
    .join("");
  return `<table role="presentation" width="${max * 28}" cellpadding="0" cellspacing="3"><tr>${cells}</tr></table>`;
}

function openpos(d: ReportView) {
  if (!d.open.length) return section("Open positions", "", { count: "0", empty: "None.", name: "open-positions" });
  const max = d.plan.maxHoldDays;
  const rows = d.open.map((t, i) => {
    const top = row(td(tickerLine(t.ticker, `${t.qty} shares`, 15), "vertical-align:middle;"), td(chg(t.ret, 2, 14), "vertical-align:middle;", ' align="right"'));
    const eop = t.endOfPilot ? " · end of pilot" : "";
    const when = row(
      td(timer(t.day, max), `width:${max * 28 + 8}px;vertical-align:middle;`),
      td(small(`<b style="color:${INK};">Day ${t.day} of ${max}</b> · sold by ${esc(t.sellBy)} at the latest${eop}`), "vertical-align:middle;"),
    );
    const lv = small(`Stop-loss ${num(money(t.stop))} &nbsp;·&nbsp; target ${num(money(t.target))}`);
    return (i === 0 ? "" : divider()) + "<!-- repeat: open-position -->" + top + spacer(6) + when + spacer(4) + lv + "<!-- /repeat -->";
  });
  return section("Open positions", rows.join(""), { count: String(d.open.length), kick: "Unrealised return since bought", name: "open-positions" });
}

function why(d: ReportView) {
  const w = d.why;
  if (!w) return "";
  const close = p("The system only buys when a specific news event clears the score threshold and every risk rule.", 13, INK2, 19);
  if (w.first) {
    const inner = p("No session has run yet, so there is nothing to report from overnight.", 14, INK, 21) + spacer(10) + close;
    return "<!-- if: why-no-trades -->" + section("Why no trades", inner, { name: "why-no-trades" }) + "<!-- /if -->";
  }
  const read = Math.max(w.read, 1);
  const funnel = (
    [
      ["News items read", w.read],
      ["Signals scored", w.scored],
      ["Bought", 0],
    ] as [string, number][]
  )
    .map(
      ([name, n]) =>
        row(td(small(name, INK), "width:120px;vertical-align:middle;"), td(bar((n / read) * 100, S1, 8), "vertical-align:middle;"), td(mono(n, INK, 13, 700), "width:44px;vertical-align:middle;", ' align="right"')) +
        spacer(6),
    )
    .join("");
  const mx = Math.max(1, ...w.reasons.map(([, n]) => n));
  const reasons = w.reasons
    .map(
      ([r, n]) =>
        "<!-- repeat: rejection-reason -->" +
        row(td(mono(`${n} ×`, INK, 13, 700), "width:44px;vertical-align:top;"), td(small(esc(r), INK) + spacer(4) + bar((n / mx) * 100, INK3, 5), "vertical-align:top;")) +
        spacer(8) +
        "<!-- /repeat -->",
    )
    .join("");
  const inner = funnel + (reasons ? spacer(6) + label("Top reasons a signal was not bought") + spacer(8) + reasons : "") + spacer(4) + close;
  return "<!-- if: why-no-trades -->" + section("Why no trades", inner, { kick: "Last session", name: "why-no-trades" }) + "<!-- /if -->";
}

function plan(d: ReportView) {
  const r = d.plan;
  const rt: [string, string, string][] = [
    ["Score threshold", r.threshold.toFixed(2), "A trade needs a score above this"],
    ["Stop-loss", `−${Math.abs(r.stopPct)}%`, "Sold if it falls this far"],
    ["Take-profit", `+${r.takeProfitPct}%`, "Sold if it rises this far"],
    ["Max per stock", `${r.maxPct}%`, "Of the portfolio"],
  ];
  const tl = grid2(rt.map(([a, b, c]) => label(a) + spacer(2) + big(b, 20) + spacer(2) + small(c, INK3)));
  const notes = d.notes
    .map((n) => {
      const [bg, fg, ic] = n.kind === "warn" ? [WARNT, WARN, "!"] : [SURF2, INK2, "i"];
      return (
        "<!-- if: plan-note -->" +
        spacer(10) +
        T(
          row(
            td(
              `<div style="width:22px;height:22px;line-height:22px;border-radius:11px;background:${fg};color:#ffffff;text-align:center;font-size:13px;font-weight:700;">${ic}</div>`,
              "width:34px;vertical-align:top;",
            ),
            td(p(`<b>${esc(n.title)}</b>`, 14, INK, 20) + p(esc(n.body), 13, INK2, 19), "vertical-align:top;"),
          ),
          `background:${bg};border-radius:14px;`,
          "12px 14px",
        ) +
        "<!-- /if -->"
      );
    })
    .join("");
  let ctext: string;
  if (d.candidates === null) ctext = p("No new buys today: it’s the last day of the pilot.", 14, INK2, 21);
  else if (!d.candidates.length) ctext = p("No candidates yet; the system scans news every 15 minutes during market hours.", 14, INK2, 21);
  else
    ctext = d.candidates
      .map(
        (c, i) =>
          (i === 0 ? "" : divider()) +
          "<!-- repeat: candidate -->" +
          row(td(mono(esc(c.ticker), INK, 14, 700) + "&nbsp; " + chip(esc(c.event)), "vertical-align:middle;"), td(chip(c.score.toFixed(2), SURF2, INK, true), "vertical-align:middle;", ' align="right"')) +
          spacer(4) +
          p(esc(c.headline), 13, INK2, 19) +
          "<!-- /repeat -->",
      )
      .join("");
  const inner = tl + notes + spacer(16) + label("Candidates being watched") + spacer(10) + ctext;
  return section("Today’s plan", inner, { kick: `${esc(d.date)} session`, name: "todays-plan" });
}

function rules(d: ReportView) {
  const parts: string[] = [];
  const rc =
    d.ruleChanges
      .map(([a, b]) => "<!-- repeat: rule-change -->" + row(td(mono(esc(a), INK2, 12, 500), "width:132px;vertical-align:top;"), td(p(esc(b), 13.5, INK, 20), "vertical-align:top;")) + spacer(6) + "<!-- /repeat -->")
      .join("") || p("No rule changes.", 13.5, INK2, 20);
  parts.push(label("Rule changes") + spacer(8) + rc);
  const st = d.standing.map((s) => "<!-- repeat: standing-instruction -->" + p("• " + esc(s), 13.5, INK, 20) + "<!-- /repeat -->").join("") || p("None.", 13.5, INK2, 20);
  parts.push(label("Standing instructions") + spacer(6) + st);
  parts.push(label("Excluded") + spacer(6) + p(esc(d.excluded), 13.5, INK, 20));
  const emails = d.emails.length
    ? d.emails
        .map((m, i) => {
          const [ibg, ifg, icon, word] = m.trusted ? [GOODT, GOOD, "✓", "Trusted"] : [CRITT, CRIT, "✕", "Not trusted"];
          return (
            (i === 0 ? "" : spacer(8)) +
            "<!-- repeat: email-received -->" +
            T(
              row(
                td(
                  `<div style="width:22px;height:22px;line-height:22px;border-radius:11px;background:${ibg};color:${ifg};text-align:center;font-size:12px;font-weight:700;">${icon}</div>`,
                  "width:32px;vertical-align:top;",
                ),
                td(
                  p(`<b>${esc(m.subject || "(no subject)")}</b>`, 13.5, INK, 19) +
                    small(`From ${esc(m.from)} · ${word} · ${chip(esc(m.cls), SURF, INK2, true, LINE)}`) +
                    spacer(4) +
                    p(esc(m.action), 13, INK, 19),
                  "vertical-align:top;",
                ),
              ),
              `background:${SURF2};border-radius:14px;`,
              "12px 14px",
            ) +
            "<!-- /repeat -->"
          );
        })
        .join("")
    : p("No emails received.", 13.5, INK2, 20);
  parts.push(label("Emails received") + spacer(8) + emails);
  return section("Rules and instructions", parts.join(divider()), { name: "rules-and-instructions" });
}

const NO_CHANGES = "No changes (not enough closed trades yet, or nothing went wrong).";

function learned(d: ReportView) {
  if (!d.learned.length && !d.lessons.length) return section("What the system learned", "", { empty: NO_CHANGES, name: "learned" });
  const changes =
    d.learned
      .map(
        (l, i) =>
          (i === 0 ? "" : spacer(10)) +
          "<!-- repeat: learned-change -->" +
          p(`<b>${esc(l.parameter)}</b>`, 13.5, INK, 19) +
          spacer(2) +
          p(`${mono(esc(l.old), INK3, 14, 500)} <span style="color:${INK3};">→</span> ${mono(esc(l.next), INK, 14, 700)}`, 14, INK, 20) +
          small(esc(l.reason)) +
          "<!-- /repeat -->",
      )
      .join("") || p(NO_CHANGES, 13.5, INK2, 20);
  const les = d.lessons
    .map((l) => "<!-- repeat: lesson -->" + spacer(8) + T(p("“" + esc(l) + "”", 13.5, INK, 20), `background:${SURF2};border-radius:14px;`, "10px 14px") + "<!-- /repeat -->")
    .join("");
  const inner = label("Changes") + spacer(8) + changes + (d.lessons.length ? divider() + label("Lessons for the news analyst") + les : "");
  return section("What the system learned", inner, { kick: "Nightly review", name: "learned" });
}

function cost(d: ReportView) {
  const inner =
    grid2([label("AI cost, last day") + spacer(2) + big(money(d.cost.day), 20), label("AI cost, total so far") + spacer(2) + big(money(d.cost.total), 20)]) +
    spacer(8) +
    small("Hosting, database and data feeds run on free tiers ($0).");
  return section("Running cost", inner, { name: "running-cost" });
}

function footer(d: ReportView) {
  const u = esc(safeUrl(d.dashboardUrl));
  const btn =
    `<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr>` +
    `<td style="background:${INK};border-radius:14px;"><a href="${u}" style="display:inline-block;padding:13px 24px;font-size:14px;` +
    `font-weight:700;color:#ffffff;text-decoration:none;border-radius:14px;">Open the dashboard&nbsp;→</a></td></tr></table>`;
  return (
    "<!-- section: footer -->" +
    spacer(6) +
    btn +
    spacer(16) +
    `<div style="font-size:12px;line-height:18px;color:${INK3};text-align:center;">Paper trading only: no real money is involved.<br>` +
    `<span style="color:${INK2};"><b style="color:${INK};">Tripwire</b> · Anchorline Capital pilot, 14–18 Dec 2026</span></div>` +
    spacer(8)
  );
}

function noTrades() {
  const cells = ["Bought", "Sold", "Open"]
    .map((l) => `<td width="33%" style="padding:0 4px;">` + T(label(l) + spacer(2) + big("0", 20) + spacer(2) + small("None.", INK3), `background:${SURF2};border-radius:14px;`, "12px 14px") + "</td>")
    .join("");
  const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -4px;"><tr>${cells}</tr></table>`;
  return "<!-- if: all-trade-lists-empty -->" + section("Trades", inner, { kick: "Last session", name: "trades-empty" }) + "<!-- /if -->";
}

export function renderHtml(d: ReportView): string {
  const trades = !d.bought.length && !d.sold.length && !d.open.length ? noTrades() : bought(d) + sold(d) + openpos(d);
  const body = header() + hero(d) + why(d) + trades + plan(d) + rules(d) + learned(d) + cost(d) + footer(d);
  const pad = "&nbsp;&#847;".repeat(8);
  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(d.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${PAGE};">${preheader(d)}${pad}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE};">
<tr><td align="center" style="padding:24px 12px 28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;">
<tr><td style="font-family:${SANS};color:${INK};">
${body}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}

// ---- plain text -----------------------------------------------------------------
const unHtml = (s: string) => s.replace(/&amp;/g, "&");

export function renderText(d: ReportView): string {
  const pf = d.portfolio;
  const L: string[] = [];
  L.push(`TRIPWIRE DAILY REPORT · ${d.date.toUpperCase()}`);
  L.push(`Generated ${d.generated} · Paper account, no real money`);
  L.push("", unHtml(summary(d)), "");
  L.push("PORTFOLIO");
  L.push(`  Value         ${money(pf.value)}  (${sgn(pf.ret)} since the ${money(pf.start, false, 0)} start)`);
  L.push(`  S&P 500       ${pf.spy === null ? "—" : sgn(pf.spy)} over the same period`);
  L.push(`  Cash          ${money(pf.cash)}  (${pf.cashPct.toFixed(1)}% of the portfolio)`);
  L.push(`  Open          ${pf.open} positions`);
  L.push(`  Progress      ${pf.completed} of ${pf.target} trades complete · ${pf.winners} won · ${pf.open} open · realised ${money(pf.realised, true)}`);
  L.push("");
  if (d.why) {
    L.push("WHY NO TRADES");
    if (d.why.first) L.push("  No session has run yet. News scanning starts at 18:00 IST; US market opens 20:00 IST.");
    else {
      L.push(`  News items read ${d.why.read} · signals scored ${d.why.scored} · bought 0`);
      for (const [r, n] of d.why.reasons) L.push(`  ${String(n).padStart(3)} × ${r}`);
    }
    L.push("  The system only buys when a specific news event clears the score threshold and every risk rule.", "");
  }
  L.push(`BOUGHT (${d.bought.length})`);
  if (!d.bought.length) L.push("  None.");
  for (const t of d.bought) {
    L.push(`  ${t.ticker}  ${t.qty} shares at ${t.price === null ? "pending" : money(t.price)} · ${t.pct.toFixed(1)}% · score ${t.score.toFixed(2)}`);
    L.push(`     ${t.event} · ${t.source}`, `     ${t.reason}`, `     News: ${t.url}`);
  }
  L.push("", `SOLD (${d.sold.length})`);
  if (!d.sold.length) L.push("  None.");
  for (const t of d.sold) {
    const vs = t.vs === null ? "" : `, ${sgn(t.vs, 1, " pts")} vs S&P`;
    L.push(`  ${t.ticker}  ${sgn(t.ret)} (${money(t.pnl, true)}${vs}) · ${t.qty} shares at ${money(t.price)} · ${t.exit}`, `     News: ${t.url}`);
  }
  L.push("", `OPEN POSITIONS (${d.open.length})`);
  if (!d.open.length) L.push("  None.");
  for (const t of d.open) {
    L.push(
      `  ${t.ticker}  ${t.ret === null ? "—" : sgn(t.ret)} · ${t.qty} shares · day ${t.day} of ${d.plan.maxHoldDays} · sold by ${t.sellBy} at the latest${t.endOfPilot ? " (end of pilot)" : ""}`,
      `     Stop-loss ${money(t.stop)} · target ${money(t.target)}`,
    );
  }
  L.push("", `TODAY'S PLAN · ${d.date}`);
  L.push(`  Threshold ${d.plan.threshold.toFixed(2)} · stop-loss −${Math.abs(d.plan.stopPct)}% · take-profit +${d.plan.takeProfitPct}% · max ${d.plan.maxPct}% per stock`);
  for (const n of d.notes) L.push(`  ! ${n.title}: ${n.body}`);
  if (d.candidates === null) L.push("  No new buys today: it's the last day of the pilot.");
  else if (!d.candidates.length) L.push("  No candidates yet; the system scans news every 15 minutes during market hours.");
  else for (const c of d.candidates) L.push(`  ${c.ticker}  ${c.score.toFixed(2)} · ${c.event} · ${c.headline}`);
  L.push("", "RULES AND INSTRUCTIONS");
  if (!d.ruleChanges.length) L.push("  No rule changes.");
  for (const [a, b] of d.ruleChanges) L.push(`  ${a} · ${b}`);
  L.push(`  Standing instructions: ${d.standing.join("; ") || "None."}`);
  L.push(`  Excluded: ${d.excluded}`);
  if (!d.emails.length) L.push("  No emails received.");
  for (const m of d.emails) L.push(`  Email: "${m.subject}" from ${m.from} · ${m.trusted ? "trusted" : "not trusted"} · ${m.cls} · ${m.action}`);
  L.push("", "WHAT THE SYSTEM LEARNED");
  if (!d.learned.length && !d.lessons.length) L.push(`  ${NO_CHANGES}`);
  for (const l of d.learned) L.push(`  ${l.parameter}: ${l.old} → ${l.next}. ${l.reason}`);
  for (const l of d.lessons) L.push(`  Lesson: ${l}`);
  L.push("", "RUNNING COST");
  L.push(`  AI cost last day ${money(d.cost.day)} · total so far ${money(d.cost.total)}`);
  L.push("  Hosting, database and data feeds run on free tiers ($0).", "");
  L.push(`Open the dashboard: ${d.dashboardUrl}`);
  L.push("Paper trading only: no real money is involved.");
  return L.join("\n") + "\n";
}
