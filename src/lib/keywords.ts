// Keyword headline classifier used by the offline event study (no AI cost).

import type { EventType } from "./config";

export type Dir = "positive" | "negative" | "neutral";

export function keywordClassify(h: string): { event: EventType; direction: Dir } | null {
  const s = h.toLowerCase();
  if (/downgrade|cuts? (fy|guidance|outlook)|lowers? (fy|guidance|outlook)|misses|below estimates|investigation|subpoena|recall|files for bankruptcy|delist|public offering|priced offering|plunges/.test(s))
    return { event: "bad_news", direction: "negative" };
  if (/fda (approv|clear|grant|accept)|receives fda|approval from (the )?fda|breakthrough therapy|positive (topline|phase|pivotal)|met (its )?primary endpoint/.test(s))
    return { event: "fda_approval", direction: "positive" };
  if (/(q[1-4]|quarter|fy\d*|full[- ]year).*(eps|earnings|results|revenue|sales)|(eps|earnings|results) .*(beat|top|exceed|above)/.test(s)) {
    if (/beat|tops?|exceed|above|raises|record/.test(s)) return { event: "earnings", direction: "positive" };
    if (/miss|below|lowers|cuts|decline/.test(s)) return { event: "bad_news", direction: "negative" };
    return null;
  }
  if (/upgrade[sd]? .* to (buy|outperform|overweight)|upgrade[sd]?\b/.test(s)) return { event: "analyst_upgrade", direction: "positive" };
  if (/(buyback|share repurchase|repurchase program)/.test(s)) return { event: "buyback", direction: "positive" };
  if (/(awarded|wins|secures|lands|receives) .*(contract|order|deal)|contract (worth|valued)/.test(s)) return { event: "contract_win", direction: "positive" };
  if (/to be acquired|agrees? to be (acquired|bought)|to go private|buyout offer|takeover (bid|offer)/.test(s)) return { event: "acquisition_target", direction: "positive" };
  return null;
}
