// Code checks on the AI's event label. Gemini picks the event type; for the label that moves a score
// most, code confirms the text actually says what the label claims, and downgrades it if not.

const FDA = String.raw`(?:U\.?S\.?\s+)?(?:FDA|Food and Drug Administration(?:\s*\(\s*FDA\s*\))?)`;

/** Phrases that state an FDA approval, clearance or authorisation has happened. */
const FDA_DONE = [
  new RegExp(String.raw`\b${FDA}\s+(?:has\s+)?(?:approv(?:ed|es)|clear(?:ed|s)|authori[sz](?:ed|es)|grant(?:ed|s)\s+(?:\w+\s+){0,2}(?:approval|clearance|authori[sz]ation))\b`, "i"),
  new RegExp(String.raw`\b(?:receiv(?:ed|es|ing)|grant(?:ed|s)|w(?:on|ins)|secur(?:ed|es)|obtain(?:ed|s))\s+(?:\w+\s+){0,2}${FDA}\s+(?:\w+\s+){0,2}(?:approval|clearance|authori[sz]ation)`, "i"),
  new RegExp(String.raw`\b(?:approved|cleared|authori[sz]ed)\s+by\s+(?:the\s+)?${FDA}`, "i"),
  new RegExp(String.raw`\b${FDA}\s+(?:approval|clearance)\s+(?:of|for)\b`, "i"),
  /\b510\(k\)\s+clearance\b/i,
  /\bemergency use authori[sz]ation\b/i,
];
/** "FDA approval" mentioned only as a goal, filing or date: not an approval. */
const FDA_NOT_YET = /\b(?:seek(?:ing|s)?|submit(?:ted|s)?|fil(?:ed|es|ing)|accept(?:ed|s)?\s+(?:\w+\s+){0,4}for\s+review|pdufa|plans?\s+to|expects?|anticipat\w*|potential|pending|request(?:ed|s)?|application|under review)\b[^.]{0,60}$/i;

const PHASE3 = /\b(?:phase\s*(?:3|iii)|phase\s*2\/3|pivotal)\b/i;
const SUCCESS = /\b(?:met|meets|meeting|achiev(?:ed|es|ing))\s+(?:its\s+|the\s+|both\s+|all\s+)?(?:co-)?primary\s+(?:efficacy\s+)?endpoints?\b|\bpositive\s+(?:top-?line|pivotal)\b|\bstatistically\s+significant\b/i;
/** Phase 3 mentioned only as the next step ("support advancement into Phase 3"), not as the result. */
const PHASE3_FUTURE = /\b(?:advanc|initiat|start|begin|plan|launch|enrol|design|support|mov|progress|prepar|toward)\w*\b[^.]{0,50}\b(?:phase\s*(?:3|iii)|pivotal)\b/i;

const sentences = (t: string) => t.replace(/\s+/g, " ").split(/(?<=[.!?;])\s+/);

/**
 * True only when the text states a US FDA approval/clearance, or successful results from a Phase 3
 * (pivotal) trial. Phase 1/2 data, filings, PDUFA dates and non-US approvals all fail.
 */
export function confirmsFdaEvent(text: string): boolean {
  for (const s of sentences(text)) {
    for (const re of FDA_DONE) {
      const m = re.exec(s);
      if (m && !FDA_NOT_YET.test(s.slice(0, m.index + m[0].length))) return true;
    }
    if (PHASE3.test(s) && SUCCESS.test(s) && !PHASE3_FUTURE.test(s) && !/\bphase\s*(?:1|2|i|ii)(?:[ab])?\b(?!\/3)/i.test(s)) return true;
  }
  return false;
}
