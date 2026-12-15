"use client";

import { Icon } from "@/components/icons";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="tw-card theme-fade">
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 12, padding: "34px 24px", borderRadius: 16, border: "1px dashed var(--border-2)" }}>
        <span className="tw-si unk" role="img" aria-label="Warning" style={{ width: 52, height: 52, borderRadius: 17 }}>
          <Icon name="bang" size={24} sw={2.4} />
        </span>
        <b style={{ fontSize: 15 }}>This view could not load right now</b>
        <p className="tw-cs" style={{ margin: 0, maxWidth: 420 }}>
          The dashboard reads live data from the database and the broker, and one of them did not respond. The trading system runs separately and is not affected.
        </p>
        {error.digest && (
          <p className="tw-faint" style={{ margin: 0, fontSize: 12 }}>
            Reference: {error.digest}
          </p>
        )}
        <button type="button" onClick={reset} className="tw-btn sec" style={{ height: 40, marginTop: 4, cursor: "pointer", font: "inherit", fontWeight: 600 }}>
          Try again
        </button>
      </div>
    </section>
  );
}
