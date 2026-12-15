// Chairman status checks: icon + label + detail + a small visual + the result in words.

import type { ReactNode } from "react";
import { StatusIcon, statusKind } from "../ui";

export interface Check {
  ok: boolean | null;
  title: ReactNode;
  detail: ReactNode;
  visual?: ReactNode;
}

const WORD = { ok: ["Passed", "var(--good)"], fail: ["Failed", "var(--crit)"], unk: ["Waiting", "var(--warn)"] } as const;

export function StatusChecks({ checks }: { checks: Check[] }) {
  return (
    <div className="tw-list">
      {checks.map((c, i) => {
        const k = statusKind(c.ok);
        return (
          <div className="tw-li" key={i}>
            <StatusIcon kind={k} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontWeight: 600 }}>{c.title}</b>
              <div className="tw-cs" style={{ margin: 0 }}>
                {c.detail}
              </div>
            </div>
            {c.visual && (
              <div className="tw-hm" style={{ width: 110, flex: "0 0 110px" }}>
                {c.visual}
              </div>
            )}
            <span className="tw-lbl" style={{ color: WORD[k][1] }}>
              {WORD[k][0]}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function checksChip(checks: Check[]) {
  const fail = checks.filter((c) => c.ok === false).length;
  const wait = checks.filter((c) => c.ok === null).length;
  const kind = fail ? "fail" : wait ? "unk" : "ok";
  const text = fail ? `${fail} need attention` : wait ? `${wait} waiting` : "All clear";
  const bg = { ok: "var(--good-tint)", fail: "var(--crit-tint)", unk: "var(--warn-tint)" }[kind];
  const fg = { ok: "var(--good)", fail: "var(--crit)", unk: "var(--warn)" }[kind];
  return (
    <span className="tw-chip" style={{ paddingLeft: 4, background: bg, color: fg }}>
      <StatusIcon kind={kind} />
      {text}
    </span>
  );
}
