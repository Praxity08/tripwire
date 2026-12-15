// The vertical flowchart on How it works (tripwire-handoff HANDOFF §6.3, explainers.py → vflow()).
// Built from HTML on a CSS grid: centre column = the chain, left = side outcomes, right = the email branch,
// a magenta dashed loop from Nightly learning back to Score. Counts are live (last 24 hours).
// Below 720px it becomes one column and each node shows its side note underneath.

import type { ReactNode } from "react";
import { Icon } from "./icons";
import { Tag } from "./ui";

export interface FlowCounts {
  news: number;
  readByAi: number;
  signals: number;
  aboveThreshold: number;
  bought: number;
}

interface Node {
  title: string;
  sub: string;
  tag: "AI" | "Code" | "Broker" | "Email" | "Data";
  cls?: string;
  count?: string;
  side?: ReactNode;
  mobile?: string;
}

export function FlowVertical({
  counts,
  threshold,
  stop,
  target,
  maxPositionPct,
  maxHoldDays,
  ruleVersion,
}: {
  counts: FlowCounts;
  threshold: number;
  stop: number;
  target: number;
  maxPositionPct: number;
  maxHoldDays: number;
  ruleVersion: number;
}) {
  const t = threshold.toFixed(2);
  const nodes: Node[] = [
    { title: "News sources", sub: "Company news, SEC 8-K and Form 4 filings, every 15 minutes", tag: "Data", count: String(counts.news) },
    {
      title: "Filter",
      sub: "Set aside noise before any AI cost is spent",
      tag: "Code",
      side: (
        <>
          <b>Set aside</b>Price-target chatter, market roundups, repeats of a story already scored
        </>
      ),
      mobile: "Set aside: price-target chatter, market roundups and repeats of a story already scored.",
    },
    { title: "AI reads", sub: "Company, event type, direction, how clear it is, and why", tag: "AI", count: String(counts.readByAi) },
    { title: "Code measures", sub: "Surprise, size, freshness, room to move, volume, market", tag: "Code" },
    {
      title: "Score",
      sub: "8 factors multiplied, plus a second-source bonus",
      tag: "Code",
      cls: "key",
      count: String(counts.signals),
      mobile: "Uses the latest source trust and threshold from the nightly review.",
    },
    {
      title: "Gate",
      sub: `Is the score at or above ${t}?`,
      tag: "Code",
      cls: "gate",
      count: `${counts.aboveThreshold} pass`,
      side: (
        <>
          <b>No → not bought</b>Saved as a rejected idea, then checked against what the stock did
        </>
      ),
      mobile: "No → not bought. Saved as a rejected idea and checked later against what the stock did.",
    },
    {
      title: "Risk guard",
      sub: "All 10 hard rules must pass",
      tag: "Code",
      cls: "key",
      side: (
        <>
          <b>A rule fails → skipped</b>The rule and the reason are logged under “Signals not bought”
        </>
      ),
      mobile: "A rule fails → skipped, with the reason logged. Rule changes arrive by verified email as a new rule version.",
    },
    {
      title: "Buy",
      sub: `Bracket order on the Alpaca paper account, below ${maxPositionPct}%`,
      tag: "Broker",
      count: String(counts.bought),
      side: (
        <>
          <b>Set with the order</b>Stop-loss −{stop}% · take-profit +{target}%
        </>
      ),
      mobile: `Stop-loss −${stop}% and take-profit +${target}% are attached to the order.`,
    },
    { title: "Watch", sub: "Every 15 minutes, exits first: price, news, timer", tag: "Code" },
    {
      title: "Exit",
      sub: `Sold by trading day ${maxHoldDays} at the latest`,
      tag: "Broker",
      side: (
        <>
          <b>Exit reasons</b>
          <div className="chips">
            {["Stop-loss", "Take-profit", `${maxHoldDays}-day limit`, "Negative news", "End of pilot", "Rule change", "Trim"].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
        </>
      ),
      mobile: `Exit reasons: stop-loss, take-profit, ${maxHoldDays}-day limit, negative news, end of pilot, rule change, trim.`,
    },
    {
      title: "Nightly learning",
      sub: "03:15 IST · grade, label, adjust in small steps",
      tag: "Code",
      cls: "learn last",
      side: (
        <>
          <b>Lessons for the AI</b>Up to three short lessons, expiring after three days
        </>
      ),
      mobile: "Feeds back to step 05: tomorrow’s scores use the new source trust, threshold and stop / target.",
    },
  ];

  return (
    <div
      className="fv"
      role="img"
      aria-label={`The Tripwire chain from news sources to exit and nightly learning. Last 24 hours: ${counts.news} news items, ${counts.readByAi} read by the AI, ${counts.signals} scored, ${counts.aboveThreshold} above the threshold, ${counts.bought} bought.`}
    >
      {nodes.map((n, i) => {
        const r = i + 1;
        return (
          <div key={n.title} style={{ display: "contents" }}>
            <div className={`fv-n ${n.cls ?? ""}`} style={{ gridRow: r }}>
              <div className="fv-h">
                <span className="fv-no">{String(r).padStart(2, "0")}</span>
                <div>
                  <div className="fv-t">
                    <b>{n.title}</b>
                    <Tag>{n.tag}</Tag>
                  </div>
                  <small>{n.sub}</small>
                </div>
                {n.count !== undefined ? <span className="fv-ct">{n.count}</span> : <span />}
              </div>
              {n.mobile && <div className="fv-m">{n.mobile}</div>}
            </div>
            {n.side && (
              <>
                <div className="fv-c" style={{ gridColumn: 2, gridRow: r }} />
                <div className="fv-s" style={{ gridColumn: 1, gridRow: r }}>
                  {n.side}
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="fv-c" style={{ gridColumn: 4, gridRow: 7 }} />
      <div className="fv-em">
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
          <Icon name="mail" size={16} />
          <b style={{ fontSize: 13 }}>Rule changes</b>
          <Tag>Email</Tag>
        </div>
        {[
          ["1", "Email from Karthik"],
          ["2", "Verify the sender"],
          ["3", "Classify: rule change"],
          ["4", `Apply as a new rule version (now v${ruleVersion})`],
        ].map(([a, b]) => (
          <div className="st" key={a}>
            <i>{a}</i>
            <span>{b}</span>
          </div>
        ))}
        <span style={{ fontSize: 11.5, color: "var(--ink-3)" }}>Not verified → logged only</span>
      </div>
      <div className="fv-loop">
        <span className="fv-loopl">feeds tomorrow’s scores</span>
      </div>
    </div>
  );
}
