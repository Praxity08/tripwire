// Instruction filter: reads the inbox, applies verified rule changes, logs everything else.
// Email text is untrusted data: only a verified trusted sender can change rules, and only through
// the structured fields below. Nothing in an email can place an order directly.

import { classifyEmail, isRetryableAiError } from "./ai";
import { RulesSchema, type Rules, type TuningKey } from "./config";
import { sql } from "./db";
import { fetchUnread, sendEmail, type InboxMessage } from "./email";
import { env } from "./env";
import { getRules, saveRules, setTuning } from "./state";
import { fmtIST } from "./time";

/** Absolute limits no email can go past. Requests beyond them are clamped and the reply says so. */
const RAILS: Partial<Record<keyof Rules, { min?: number; max?: number }>> = {
  max_position_pct: { min: 1, max: 25 },
  cash_buffer_pct: { min: 2, max: 50 },
  daily_loss_kill_pct: { min: 1, max: 10 },
  max_hold_days: { min: 1, max: 3 },
  min_price: { min: 1 },
};
const TUNING_RAILS: Record<string, { min: number; max: number }> = {
  threshold: { min: 0.1, max: 0.9 },
  stop_loss_pct: { min: 1, max: 15 },
  take_profit_pct: { min: 1, max: 30 },
};

export function isTrustedSender(addr: string, trusted = env.trustedSenders()): boolean {
  const a = addr.toLowerCase().trim();
  const domain = a.split("@")[1] ?? "";
  return trusted.some((t) => (t.startsWith("@") ? domain === t.slice(1) || domain.endsWith(`.${t.slice(1)}`) : a === t));
}

function applyChanges(
  current: Rules,
  changes: { key: string; value_json: string }[],
  addInstructions: string[],
): { rules: Rules; notes: string[]; failed: string[] } {
  const next: Record<string, unknown> = { ...current };
  const notes: string[] = [];
  const failed: string[] = [];
  for (const c of changes) {
    let v: unknown;
    try {
      v = JSON.parse(c.value_json);
    } catch {
      failed.push(c.key);
      continue;
    }
    if (c.key === "excluded_tickers" && Array.isArray(v)) v = [...new Set(v.map((x) => String(x).toUpperCase().trim()))];
    const rail = RAILS[c.key as keyof Rules];
    if (rail && typeof v === "number") {
      const clamped = Math.min(rail.max ?? Infinity, Math.max(rail.min ?? -Infinity, v));
      if (clamped !== v) notes.push(`${c.key} requested ${v}, set to the safety limit ${clamped}`);
      v = clamped;
    }
    next[c.key] = v;
  }
  if (addInstructions.length) {
    next.custom_instructions = [...current.custom_instructions, ...addInstructions].slice(-10);
  }
  const parsed = RulesSchema.safeParse(next);
  if (!parsed.success) return { rules: current, notes, failed: [...failed, "validation"] };
  return { rules: parsed.data, notes, failed };
}

async function reply(m: InboxMessage, text: string) {
  const footer = env.appUrl() ? `\n\nDashboard: ${env.appUrl()}/karthik` : "";
  await sendEmail({
    to: m.from,
    subject: m.subject.toLowerCase().startsWith("re:") ? m.subject : `Re: ${m.subject || "(no subject)"}`,
    text: `${text}${footer}\n\n— Tripwire, Anchorline Capital pilot (automated)`,
    inReplyTo: m.messageId,
  });
}


/**
 * Keeps only what the sender wrote in a reply: drops quoted lines ("> …") and everything from the
 * first quote header ("On … wrote:", "-----Original Message-----", Outlook's "From: … Sent: …").
 * A reply to the daily report then carries only the new instruction, not the report's own text.
 */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    const next = (lines[i + 1] ?? "").trim();
    if (/^On\b.{0,300}\bwrote:$/i.test(l) || (/^On\b/i.test(l) && /^.{0,120}wrote:$/i.test(next) && !/[.!?]$/.test(l))) break;
    if (/^-{2,}\s*(Original|Forwarded) Message\s*-{2,}$/i.test(l)) break;
    if (/^_{8,}$/.test(l)) break;
    if (/^From:\s.+/i.test(l) && lines.slice(i + 1, i + 5).some((x) => /^(Sent|Date):\s/i.test(x.trim()))) break;
    if (l.startsWith(">")) continue;
    out.push(lines[i]);
  }
  return out.join("\n").trim();
}

/** One instruction to act on: an email from a verified sender, or the passcode-checked dashboard box. */
export interface Instruction {
  id: string;
  from: string;
  subject: string;
  body: string;
  date: Date;
  authPass: boolean;
}
export interface InstructionResult {
  classification: "rule_change" | "question" | "unclear" | "other";
  action: string;
  /** what Tripwire says back (emailed for an email, shown on the page for the dashboard box) */
  reply: string | null;
  applied: boolean;
}

/** Reads an instruction with Gemini and applies any rule change within the safety limits. */
export async function handleInstruction(job: string, m: Instruction): Promise<InstructionResult> {
  const current = await getRules();
  const body = stripQuoted(m.body) || m.body.slice(0, 2000);
  const { decision } = await classifyEmail({ job, subject: m.subject, body, currentRulesJson: JSON.stringify(current) });
  if (!decision)
    return {
      classification: "unclear",
      action: "Could not parse; no change",
      reply: "I received your message but could not process it automatically. The current rules stay in force; please resend with the change stated plainly.",
      applied: false,
    };

  if (decision.classification === "rule_change") {
    const { rules, notes, failed } = applyChanges(current, decision.rule_changes, decision.add_custom_instructions);
    const tuningDone: string[] = [];
    for (const t of decision.tuning_changes) {
      const rail = TUNING_RAILS[t.key];
      const v = Math.min(rail.max, Math.max(rail.min, t.value));
      if (v !== t.value) notes.push(`${t.key} requested ${t.value}, set to the safety limit ${v}`);
      await setTuning(t.key as TuningKey, v, m.id);
      tuningDone.push(`${t.key} = ${v}`);
    }
    const changed = JSON.stringify(rules) !== JSON.stringify(current) || tuningDone.length > 0;
    if (failed.includes("validation") && !tuningDone.length)
      return {
        classification: "unclear",
        action: "Validation failed; no change",
        reply: `I understood this as a rule change but the result did not pass validation, so the current rules stay in force. Could you restate the change? (${decision.summary})`,
        applied: false,
      };
    if (changed) await saveRules(rules, decision.summary + (tuningDone.length ? ` [${tuningDone.join(", ")}]` : ""), m.id);
    const text = [
      decision.reply,
      notes.length ? `\nSafety limits applied: ${notes.join("; ")}.` : "",
      `\nEffective from ${fmtIST(new Date())}. Positions affected by the change are adjusted at the next cycle (within 15 minutes during market hours).`,
    ].join("");
    return { classification: "rule_change", action: changed ? `Applied: ${decision.summary}` : "No effective change", reply: text, applied: changed };
  }
  if (decision.classification === "unclear")
    return { classification: "unclear", action: "Asked for clarification; no change", reply: decision.reply, applied: false };
  if (decision.classification === "question")
    return {
      classification: "question",
      action: "Acknowledged; pointed to dashboard",
      reply: "Thanks for your question. This channel applies changes to the pilot's rules; live figures, every trade and its reason are on the dashboard, and the daily report arrives before each US market open.",
      applied: false,
    };
  return { classification: "other", action: "Logged only", reply: null, applied: false };
}

export async function logInstruction(m: Instruction, r: { classification: string; action: string }, replied: boolean) {
  await sql`INSERT INTO emails (id, from_addr, subject, body, received_at, auth_pass, classification, action_taken, reply_sent)
            VALUES (${m.id}, ${m.from}, ${m.subject}, ${m.body.slice(0, 10000)}, ${m.date.toISOString()}, ${m.authPass},
                    ${r.classification}, ${r.action}, ${replied})
            ON CONFLICT (id) DO NOTHING`;
}

export async function checkInbox(job: string) {
  const { messages, markRead } = await fetchUnread(25);
  const results: string[] = [];
  // Emails not handled this run (the AI was busy or down) stay unread, so the next run retries them.
  const retryLater: number[] = [];
  try {
    for (const [i, m] of messages.entries()) {
      const done = await sql`SELECT 1 FROM emails WHERE id = ${m.messageId}`;
      if (done.length) continue;
      if (m.from === env.gmailUser().toLowerCase()) continue; // our own sent copies
      const ins: Instruction = { id: m.messageId, from: m.from, subject: m.subject, body: m.text, date: m.date, authPass: m.authPass };

      if (!isTrustedSender(m.from) || !m.authPass) {
        const why = !isTrustedSender(m.from) ? "sender not on the trusted list" : "sender authentication (SPF/DKIM/DMARC) failed";
        await logInstruction(ins, { classification: "untrusted", action: `Logged only, no action: ${why}` }, false);
        results.push(`ignored ${m.from} (${why})`);
        continue;
      }

      let r: InstructionResult;
      try {
        r = await handleInstruction(job, ins);
      } catch (e) {
        if (!isRetryableAiError(e)) throw e;
        retryLater.push(...messages.slice(i).map((x) => x.uid));
        results.push(`AI busy: ${messages.length - i} email(s) left unread for the next run`);
        break;
      }
      if (r.reply) await reply(m, r.reply);
      await logInstruction(ins, r, !!r.reply);
      results.push(`${r.classification} from ${m.from}: ${r.action}`);
    }
  } catch (e) {
    // Anything else unexpected: leave the unhandled emails unread rather than lose them.
    for (const m of messages) {
      const done = await sql`SELECT 1 FROM emails WHERE id = ${m.messageId}`.catch(() => [1]);
      if (!done.length && !retryLater.includes(m.uid)) retryLater.push(m.uid);
    }
    throw e;
  } finally {
    await markRead(retryLater);
  }
  return { checked: messages.length, results };
}
