// Instruction filter: reads the inbox, applies verified rule changes, logs everything else.
// Email text is untrusted data: only a verified trusted sender can change rules, and only through
// the structured fields below. Nothing in an email can place an order directly.

import { classifyEmail } from "./ai";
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

async function log(m: InboxMessage, classification: string, action: string, replied: boolean) {
  await sql`INSERT INTO emails (id, from_addr, subject, body, received_at, auth_pass, classification, action_taken, reply_sent)
            VALUES (${m.messageId}, ${m.from}, ${m.subject}, ${m.text.slice(0, 10000)}, ${m.date.toISOString()}, ${m.authPass},
                    ${classification}, ${action}, ${replied})
            ON CONFLICT (id) DO NOTHING`;
}

export async function checkInbox(job: string) {
  const { messages, markRead } = await fetchUnread(25);
  const results: string[] = [];
  try {
    for (const m of messages) {
      const done = await sql`SELECT 1 FROM emails WHERE id = ${m.messageId}`;
      if (done.length) continue;
      if (m.from === env.gmailUser().toLowerCase()) continue; // our own sent copies

      if (!isTrustedSender(m.from) || !m.authPass) {
        const why = !isTrustedSender(m.from) ? "sender not on the trusted list" : "sender authentication (SPF/DKIM/DMARC) failed";
        await log(m, "untrusted", `Logged only, no action: ${why}`, false);
        results.push(`ignored ${m.from} (${why})`);
        continue;
      }

      const current = await getRules();
      const { decision } = await classifyEmail({
        job,
        subject: m.subject,
        body: m.text,
        currentRulesJson: JSON.stringify(current),
      });
      if (!decision) {
        await reply(m, "I received your email but could not process it automatically. The current rules stay in force; please resend with the change stated plainly.");
        await log(m, "unclear", "Could not parse; no change", true);
        continue;
      }

      if (decision.classification === "rule_change") {
        const { rules, notes, failed } = applyChanges(current, decision.rule_changes, decision.add_custom_instructions);
        const tuningDone: string[] = [];
        for (const t of decision.tuning_changes) {
          const rail = TUNING_RAILS[t.key];
          const v = Math.min(rail.max, Math.max(rail.min, t.value));
          if (v !== t.value) notes.push(`${t.key} requested ${t.value}, set to the safety limit ${v}`);
          await setTuning(t.key as TuningKey, v, m.messageId);
          tuningDone.push(`${t.key} = ${v}`);
        }
        const changed = JSON.stringify(rules) !== JSON.stringify(current) || tuningDone.length > 0;
        if (failed.includes("validation") && !tuningDone.length) {
          await reply(m, `I understood this as a rule change but the result did not pass validation, so the current rules stay in force. Could you restate the change? (${decision.summary})`);
          await log(m, "unclear", "Validation failed; no change", true);
          continue;
        }
        if (changed) await saveRules(rules, decision.summary + (tuningDone.length ? ` [${tuningDone.join(", ")}]` : ""), m.messageId);
        const when = fmtIST(new Date());
        const text = [
          decision.reply,
          notes.length ? `\nSafety limits applied: ${notes.join("; ")}.` : "",
          `\nEffective from ${when}. Positions affected by the change are adjusted at the next cycle (within 15 minutes during market hours).`,
        ].join("");
        await reply(m, text);
        await log(m, "rule_change", changed ? `Applied: ${decision.summary}` : "No effective change", true);
        results.push(`applied rule change from ${m.from}`);
      } else if (decision.classification === "unclear") {
        await reply(m, decision.reply);
        await log(m, "unclear", "Asked for clarification; no change", true);
      } else if (decision.classification === "question") {
        await reply(
          m,
          "Thanks for your question. This mailbox applies changes to the pilot's rules; live figures, every trade and its reason are on the dashboard, and the daily report arrives before each US market open.",
        );
        await log(m, "question", "Acknowledged; pointed to dashboard", true);
      } else {
        await log(m, "other", "Logged only", false);
      }
    }
  } finally {
    await markRead();
  }
  return { checked: messages.length, results };
}
