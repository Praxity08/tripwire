"use client";

import { useActionState } from "react";
import { submitInstruction, type InstructionState } from "@/app/karthik/actions";

const initial: InstructionState = { ok: null, message: "", text: "", n: 0 };

/** Passcode-gated box on Karthik's page for rule changes, handled exactly like a trusted email. */
export function InstructionForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(submitInstruction, initial);
  if (!enabled)
    return <p className="tw-cs">The rule-change box is switched off until a passcode is set on the server. Email changes still work.</p>;
  return (
    <form action={action} className="ins-form">
      <label className="ins-label" htmlFor="ins-text">
        The change you want
      </label>
      <textarea
        key={state.n}
        id="ins-text"
        name="instruction"
        defaultValue={state.text}
        className="ins-input"
        rows={3}
        maxLength={2000}
        required
        placeholder="For example: Don’t buy Tesla (TSLA) for the rest of the pilot."
      />
      <div className="ins-row">
        <div style={{ flex: "1 1 180px" }}>
          <label className="ins-label" htmlFor="ins-pass">
            Passcode
          </label>
          <input id="ins-pass" name="passcode" type="password" className="ins-input" autoComplete="current-password" required />
        </div>
        <button className="tw-btn pri" type="submit" disabled={pending} style={{ alignSelf: "flex-end" }}>
          {pending ? "Applying…" : "Apply change"}
        </button>
      </div>
      {state.message && (
        <p className={`ins-msg ${state.ok ? "ok" : state.ok === false ? "no" : ""}`} aria-live="polite">
          {state.message}
        </p>
      )}
    </form>
  );
}
