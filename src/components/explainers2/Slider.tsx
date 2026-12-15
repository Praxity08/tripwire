// Tuning slider (Learning #tuning): track with the allowed range, a knob at today's value, bound labels.

import type { ReactNode } from "react";
import { clamp } from "../ui";

export function Slider({
  name,
  note,
  lo,
  hi,
  value,
  loLabel,
  hiLabel,
  valueLabel,
  start,
}: {
  name: ReactNode;
  note?: ReactNode;
  lo: number;
  hi: number;
  value: number;
  loLabel: string;
  hiLabel: string;
  valueLabel: ReactNode;
  /** optional starting value, shown as a thin tick */
  start?: number;
}) {
  const X = (v: number) => clamp(((v - lo) / (hi - lo || 1)) * 100);
  return (
    <div className="sld-r">
      <div>
        <b style={{ fontSize: 13.5 }}>{name}</b>
        {note && (
          <div className="tw-cs" style={{ margin: 0 }}>
            {note}
          </div>
        )}
      </div>
      <div
        className="sld-t"
        role="img"
        aria-label={`${typeof name === "string" ? name : "Setting"}: ${value} (allowed ${loLabel} to ${hiLabel})`}
      >
        <span className="rngb" style={{ left: 0, right: 0 }} />
        {start !== undefined && start !== value && (
          <span
            style={{
              position: "absolute",
              top: -4,
              bottom: -4,
              width: 2,
              borderRadius: 2,
              background: "var(--ink-3)",
              left: `${X(start)}%`,
            }}
          />
        )}
        <span className="th" style={{ left: `${X(value)}%` }} />
        <span className="lb" style={{ left: 0, transform: "none" }}>
          {loLabel}
        </span>
        <span
          className="lb"
          style={{ left: "auto", right: 0, transform: "none" }}
        >
          {hiLabel}
        </span>
      </div>
      <b className="n" style={{ textAlign: "right" }}>
        {valueLabel}
      </b>
    </div>
  );
}
