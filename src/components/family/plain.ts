// Plain-language wording for the family view (no jargon). Keyed by the system's event and exit codes.

export const WHY_PLAIN: Record<string, string> = {
  earnings: "Bought on its quarterly results.",
  fda_approval: "Bought after news of an FDA approval or trial success.",
  contract_win: "Bought after it won a large contract.",
  insider_buying: "Bought after several of its own directors bought shares.",
  buyback: "Bought after it announced it would buy back its own shares.",
  analyst_upgrade: "Bought after a professional analyst raised their view of it.",
  acquisition_target: "Bought after news that another company may buy it.",
  macro: "Bought on economy-wide news.",
  other: "Bought on a specific piece of company news.",
};

export const EXIT_PLAIN: Record<string, string> = {
  take_profit: "sold when it reached its target",
  stop_loss: "sold automatically when it fell to its limit",
  time_limit: "sold at the three-day limit",
  bad_news: "sold early after bad news",
  pilot_end: "sold at the end of the pilot",
  rule_change: "sold after a change to the rules",
  trim: "partly sold to stay under the limit",
};

export const whyPlain = (event: string | null | undefined) => WHY_PLAIN[event ?? ""] ?? WHY_PLAIN.other;
export const exitPlain = (reason: string | null | undefined) => EXIT_PLAIN[reason ?? ""] ?? "sold";

/** "Good morning / afternoon / evening" by the time in India. */
export function greeting(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(now));
  return h < 12 ? "Good morning." : h < 17 ? "Good afternoon." : "Good evening.";
}
