// A small titled panel used inside explainer cards (replaces the old Page.tsx Box).

import type { ReactNode } from "react";
import { Tag } from "../ui";

export function Box({ title, tag, children }: { title: ReactNode; tag?: string; children: ReactNode }) {
  return (
    <div className="tw-pane" style={{ background: "var(--surface-2)", borderColor: "transparent" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <b style={{ fontSize: 13.5 }}>{title}</b>
        {tag && <Tag>{tag}</Tag>}
      </div>
      <p className="tw-cs" style={{ margin: "4px 0 0", lineHeight: 1.45 }}>
        {children}
      </p>
    </div>
  );
}
