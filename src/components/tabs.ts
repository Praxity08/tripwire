// Every page of the site, grouped as the navigation shows them.
import type { IconName } from "./icons";

export interface TabItem {
  href: string;
  label: string;
  short: string;
  blurb: string;
  icon: IconName;
}

export const TABS: { group: string; items: TabItem[] }[] = [
  {
    group: "Dashboards",
    items: [
      { href: "/", icon: "overview", label: "Overview", short: "Overview", blurb: "Where the pilot stands right now, and a map of this site." },
      { href: "/karthik", icon: "karthik", label: "Investment head", short: "Investment head", blurb: "Every trade with its news, reason and score breakdown; rules, inbox, learning and daily running cost." },
      { href: "/family", icon: "family", label: "Family view", short: "Family", blurb: "One family's 1/14 share of the portfolio, in plain language." },
      { href: "/anand", icon: "anand", label: "Chairman summary", short: "Chairman", blurb: "The pilot on one page: return against the market, scorecard, cost and status checks." },
      { href: "/reports", icon: "reports", label: "Daily reports", short: "Reports", blurb: "Every evening email exactly as it was sent." },
    ],
  },
  {
    group: "How Tripwire works",
    items: [
      { href: "/how-it-works", icon: "how", label: "How it works", short: "How it works", blurb: "The flowchart: from a news story to a trade, an exit and a lesson. What each part does." },
      { href: "/scoring", icon: "scoring", label: "Scoring rubric", short: "Scoring", blurb: "The eight factors, how each is measured, and how a score becomes a position size." },
      { href: "/safety", icon: "safety", label: "Rules & safety", short: "Safety", blurb: "The ten hard rules in code, and how Karthik's emails can change them." },
      { href: "/learning", icon: "learning", label: "Learning loop", short: "Learning", blurb: "How Tripwire grades itself every night and what it may change." },
      { href: "/brief", icon: "brief", label: "Brief checklist", short: "Brief", blurb: "Every requirement in the pilot brief, how it is met, and where to check it." },
      { href: "/story", icon: "story", label: "Story", short: "Story", blurb: "Who Tripwire is, why it exists, and how it talks." },
    ],
  },
];

export const ALL_TABS = TABS.flatMap((g) => g.items.map((t) => ({ ...t, group: g.group })));

/** The tab a path belongs to (e.g. /reports/2026-12-14 → Reports). */
export function tabFor(path: string) {
  return (
    ALL_TABS.find((t) => (t.href === "/" ? path === "/" : path === t.href || path.startsWith(t.href + "/"))) ?? ALL_TABS[0]
  );
}

/** Explainer reading order, for previous/next links. */
export const EXPLAINER_ORDER = TABS[1].items;
