import { describe, expect, it } from "vitest";
import { renderHtml, renderText, type ReportView } from "../src/lib/report-email";
import { BUSY, FIRST, LAST, QUIET, maxCase } from "./report-fixtures";

const CASES: [string, ReportView][] = [
  ["busy", BUSY],
  ["quiet", QUIET],
  ["first", FIRST],
  ["last", LAST],
  ["max", maxCase()],
];
const kb = (s: string) => Buffer.byteLength(s, "utf8") / 1024;
/** Visible text of the HTML (tags, comments and the head removed). */
const visible = (h: string) =>
  h
    .replace(/<head>[\s\S]*?<\/head>/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ");

describe("daily report email", () => {
  it.each(CASES)("%s renders under 100 KB with Gmail-safe markup", (_, d) => {
    const h = renderHtml(d);
    expect(kb(h)).toBeLessThan(100);
    for (const bad of ["<style", "display:flex", "display:grid", "var(", "<script", "<img"]) expect(h).not.toContain(bad);
    expect(h).toContain('<meta name="color-scheme" content="light dark">');
    expect(renderText(d).length).toBeGreaterThan(200);
  });

  it("shows 'Why no trades' only when nothing was bought or sold", () => {
    expect(renderHtml(QUIET)).toContain("section: why-no-trades");
    expect(renderHtml(FIRST)).toContain("section: why-no-trades");
    expect(renderHtml(BUSY)).not.toContain("section: why-no-trades");
    expect(renderHtml({ ...QUIET, open: BUSY.open, why: null })).not.toContain("section: why-no-trades");
  });

  it("merges the trade lists only when bought, sold and open are all empty", () => {
    expect(renderHtml(QUIET)).toContain("section: trades-empty");
    expect(renderHtml(BUSY)).not.toContain("section: trades-empty");
    const openOnly = renderHtml({ ...QUIET, open: BUSY.open, why: null });
    expect(openOnly).not.toContain("section: trades-empty");
    expect(openOnly).toContain("section: trades-bought");
  });

  it("shows the last-day note only on the last pilot day", () => {
    expect(renderHtml(LAST)).toContain("Last day of the pilot: no new buys");
    expect(renderHtml(LAST)).toContain("No new buys today");
    for (const d of [BUSY, QUIET, FIRST]) expect(renderHtml(d)).not.toContain("Last day of the pilot");
  });

  it("links every bought and sold row and shows no bare URLs", () => {
    const h = renderHtml(BUSY);
    for (const block of h.split("<!-- repeat: trade-bought -->").slice(1)) expect(block.split("<!-- /repeat -->")[0]).toMatch(/<a href="https?:\/\//);
    for (const block of h.split("<!-- repeat: trade-sold -->").slice(1)) expect(block.split("<!-- /repeat -->")[0]).toMatch(/<a href="https?:\/\//);
    expect(visible(h)).not.toMatch(/https?:\/\//);
  });

  it("escapes data text", () => {
    const evil: ReportView = {
      ...BUSY,
      emails: [{ from: "x@y <z>", subject: "<script>alert(1)</script> & co", cls: "untrusted", trusted: false, action: "Ignored" }],
      candidates: [{ ticker: "AB&C", event: "Contract win", score: 0.2, headline: "Big <b>deal</b> & more" }],
      bought: [{ ...BUSY.bought[0], reason: "<img src=x onerror=1> & more", url: 'javascript:alert(1)"' }],
    };
    const h = renderHtml(evil);
    expect(h).not.toContain("<script>");
    expect(h).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; co");
    expect(h).toContain("Big &lt;b&gt;deal&lt;/b&gt; &amp; more");
    expect(h).not.toContain("<img");
    expect(h).not.toContain("javascript:");
  });

  it("puts a sign on every percentage and dollar change", () => {
    for (const d of [BUSY, LAST, maxCase()]) {
      const h = renderHtml(d);
      // Every figure coloured as a gain or loss carries a +/− sign; change spans also carry an arrow.
      const coloured = [...h.matchAll(/color:(?:#127a38|#c9302f);[^>]*>([^<]*)</g)].map((m) => m[1].replace(/&nbsp;/g, " ").trim()).filter((x) => /\d/.test(x));
      expect(coloured.length).toBeGreaterThan(5);
      for (const x of coloured) expect(x).toMatch(/[+−]/);
      const spans = [...h.matchAll(/font-weight:700;font-size:\d+px;color:(?:#127a38|#c9302f);white-space:nowrap;">([^<]*)</g)].map((m) => m[1]);
      for (const x of spans) expect(x).toMatch(/^[▲▼] [+−]/);
    }
    const t = visible(renderHtml(BUSY)).replace(/&nbsp;/g, " ");
    expect(t).toContain("▲ +6.12%");
    expect(t).toContain("▼ −4.00%");
    expect(t).toContain("−$232.00");
    expect(renderText(BUSY)).toContain("PAYX  −4.00% (−$232.00, −4.2 pts vs S&P)");
  });

  it("builds the summary line from the numbers in the email", () => {
    expect(renderHtml(BUSY)).toContain("Up 0.84% since the start, ahead of the S&amp;P 500 (+0.31%). Bought 7 and sold 5 in the last session; 7 open. 12 of 20 trades complete.");
    expect(renderHtml(QUIET)).toContain("No trades in the last session: nothing cleared every rule.");
    expect(renderHtml(LAST)).toContain("19 of 20 trades complete, and the last 3 close tonight.");
    expect(renderHtml(FIRST)).toContain("The pilot starts tonight.");
  });
});
