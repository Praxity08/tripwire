"use server";

import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { isRetryableAiError } from "@/lib/ai";
import { env } from "@/lib/env";
import { handleInstruction, logInstruction } from "@/lib/inbox";

export interface InstructionState {
  ok: boolean | null;
  message: string;
  /** the instruction as typed, kept in the box when nothing was applied */
  text: string;
  n: number;
}

// Slows guessing: each wrong passcode waits, and a burst of them locks the box for a while (per server instance).
let failures = 0;
let lockedUntil = 0;

const digest = (s: string) => createHash("sha256").update(s).digest();

/** The rule-change box on Karthik's page: same handling as a trusted email, gated by a passcode. */
export async function submitInstruction(prev: InstructionState, form: FormData): Promise<InstructionState> {
  const typed = String(form.get("instruction") ?? "");
  const res = (ok: boolean, message: string, keep = !ok): InstructionState => ({ ok, message, text: keep ? typed : "", n: prev.n + 1 });
  // With no DASHBOARD_PASSCODE set the box is open to anyone with the link; set one to require it.
  const expected = env.dashboardPasscode();
  if (expected) {
    if (Date.now() < lockedUntil) return res(false, "Too many wrong passcodes. Try again in a few minutes, or email the change instead.");
    const passcode = String(form.get("passcode") ?? "");
    if (!timingSafeEqual(digest(passcode), digest(expected))) {
      failures++;
      if (failures >= 5) {
        lockedUntil = Date.now() + 10 * 60_000;
        failures = 0;
      }
      await new Promise((r) => setTimeout(r, 1200));
      return res(false, "Wrong passcode. Nothing was changed.");
    }
    failures = 0;
  }
  const text = typed.trim();
  if (text.length < 5) return res(false, "Write the change you want, for example: “Don’t buy Tesla (TSLA) for the rest of the pilot.”");
  if (text.length > 2000) return res(false, "That’s too long. Keep the instruction under 2,000 characters.");

  const ins = { id: `dashboard-${randomUUID()}`, from: "Karthik’s dashboard", subject: "Instruction from the dashboard", body: text, date: new Date(), authPass: true };
  try {
    const r = await handleInstruction("dashboard_instruction", ins);
    await logInstruction(ins, r, false);
    revalidatePath("/karthik");
    return res(r.applied, r.reply ?? "Logged. No rule change was needed.", r.classification === "unclear");
  } catch (e) {
    console.error("dashboard instruction failed", e);
    if (isRetryableAiError(e))
      return res(false, "The AI that reads instructions is busy right now (Google’s servers are overloaded). Nothing was changed. Try again in a minute, or email the change: emails are retried automatically.");
    return res(false, "Something went wrong reading the instruction. The current rules stay in force; try again or email the change.");
  }
}
