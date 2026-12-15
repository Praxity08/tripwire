// Shared building blocks for every page (Tripwire design system, see tripwire-handoff System.html).
// Class names come from src/app/tripwire.css, which matches the mockup HTML.

import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "./icons";

// ---------------------------------------------------------------- formatting
const finite = (v: unknown): v is number => v !== null && v !== undefined && Number.isFinite(Number(v));

export const money = (v: number | null | undefined, dp = 2) =>
  !finite(v) ? "—" : `${Number(v) < 0 ? "−" : ""}$${Math.abs(Number(v)).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;

/** "+$241.10" / "−$148.20" */
export const signedMoney = (v: number | null | undefined, dp = 2) =>
  !finite(v) ? "—" : `${Number(v) >= 0 ? "+" : "−"}$${Math.abs(Number(v)).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;

export const pct = (v: number | null | undefined, dp = 2) =>
  !finite(v) ? "—" : `${Number(v) >= 0 ? "+" : "−"}${Math.abs(Number(v)).toFixed(dp)}%`;

export const num = (v: unknown, dp = 2) => (!finite(v) ? "—" : Number(v).toFixed(dp));

export const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

// ---------------------------------------------------------------- signed values
/** Signed change with an arrow so it never relies on colour alone: "▲ 0.42%". */
export function Delta({ v, dp = 2, suffix = "%", className = "" }: { v: number | null | undefined; dp?: number; suffix?: string; className?: string }) {
  if (!finite(v)) return <span className="tw-faint">—</span>;
  const up = Number(v) >= 0;
  return (
    <span className={`tw-d ${up ? "up" : "down"} ${className}`}>
      {up ? "▲" : "▼"} {Math.abs(Number(v)).toFixed(dp)}
      {suffix}
    </span>
  );
}

/** "+$241.10" in gain/loss colour (the sign carries the meaning, colour adds to it). */
export function SignedMoney({ v, dp = 2 }: { v: number | null | undefined; dp?: number }) {
  if (!finite(v)) return <span className="tw-faint">—</span>;
  return <span className={`tw-d ${Number(v) >= 0 ? "up" : "down"}`}>{signedMoney(v, dp)}</span>;
}

/** Dollar amount with the cents set smaller, as in the KPI tiles: $100,420<small>.15</small> */
export function MoneyBig({ v, dp = 2 }: { v: number | null | undefined; dp?: number }) {
  if (!finite(v)) return <span className="tw-faint">—</span>;
  const s = money(v, dp);
  const i = s.lastIndexOf(".");
  if (i < 0 || dp === 0) return <>{s}</>;
  return (
    <>
      {s.slice(0, i)}
      <small>{s.slice(i)}</small>
    </>
  );
}

// ---------------------------------------------------------------- containers
export function Card({
  title,
  subtitle,
  id,
  right,
  children,
  className = "",
  style,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  id?: string;
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <section className={`tw-card theme-fade ${className}`} id={id} style={style}>
      {title && (
        <div className="tw-ch">
          <div>
            <h2 className="tw-ct">{title}</h2>
            {subtitle && <p className="tw-cs">{subtitle}</p>}
          </div>
          {right ?? (id ? <span className="tw-anc">#{id}</span> : null)}
        </div>
      )}
      {children}
    </section>
  );
}

/** KPI tile: label → big value → optional visual → note. */
export function Stat({ label, value, visual, note, labelExtra }: { label: ReactNode; value: ReactNode; visual?: ReactNode; note?: ReactNode; labelExtra?: ReactNode }) {
  return (
    <div className="tw-kpi theme-fade">
      <div className="tw-kl">
        {label}
        {labelExtra}
      </div>
      <div className="tw-kv">{value}</div>
      {visual && <div style={{ margin: "4px 0 2px" }}>{visual}</div>}
      {note && <div className="tw-kn">{note}</div>}
    </div>
  );
}

export function Kpis({ children, cols = 5 }: { children: ReactNode; cols?: 3 | 4 | 5 }) {
  return <div className={`tw-kpis${cols === 4 ? " k4" : cols === 3 ? " k3" : ""}`}>{children}</div>;
}

/** Grid row. `layout` matches the mockup classes: "2-1" | "1-1" | "3" | "4" | "3-2". */
export function Row({ layout, children, style }: { layout: "2-1" | "1-1" | "3" | "4" | "3-2"; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className={`tw-g c-${layout}`} style={style}>
      {children}
    </div>
  );
}

export function Pane({ children, style, className = "" }: { children: ReactNode; style?: CSSProperties; className?: string }) {
  return (
    <div className={`tw-pane theme-fade ${className}`} style={style}>
      {children}
    </div>
  );
}

export function PageHeader({ kicker, title, sub, right }: { kicker?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="tw-ph">
      <div>
        {kicker && <p className="tw-kick">{kicker}</p>}
        <h1 className="tw-h1">{title}</h1>
        {sub && <p className="tw-sub">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

// ---------------------------------------------------------------- small pieces
export type StatusKind = "ok" | "fail" | "unk";

/** Status icon: tinted circle with ✓ ✕ ! glyph. Always put a text label beside it. */
export function StatusIcon({ kind, label }: { kind: StatusKind; label?: string }) {
  const k = { ok: ["check", "Passed"], fail: ["x", "Failed"], unk: ["bang", "Waiting"] }[kind] as [IconName, string];
  return (
    <span className={`tw-si ${kind}`} role="img" aria-label={label ?? k[1]}>
      <Icon name={k[0]} size={14} sw={2.4} />
    </span>
  );
}

/** Icon + label in one line (replaces the old StatusDot). ok: true = passed, false = failed, null = waiting. */
export function StatusDot({ ok, label }: { ok: boolean | null; label: ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <StatusIcon kind={ok === null ? "unk" : ok ? "ok" : "fail"} />
      <span>{label}</span>
    </span>
  );
}

export const statusKind = (ok: boolean | null): StatusKind => (ok === null ? "unk" : ok ? "ok" : "fail");

export function Tag({ children }: { children: ReactNode }) {
  return <span className="tw-tag">{children}</span>;
}

export function Chip({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <span className="tw-chip" style={style}>
      {children}
    </span>
  );
}

/** External news link with ↗. Opens in a new tab. */
export function Ext({ href, children, className = "" }: { href: string | null | undefined; children: ReactNode; className?: string }) {
  if (!href) return <span className="tw-faint">{children}</span>;
  return (
    <a className={`tw-ext ${className}`} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <Icon name="ext" size={13} sw={2} />
    </a>
  );
}

export function Ticker({ symbol, name }: { symbol: string; name?: string | null }) {
  return (
    <span className="a-tk" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
      <span className="tw-tk">{symbol}</span>
      {name && <span style={{ fontSize: 12, color: "var(--ink-2)" }}>{name}</span>}
    </span>
  );
}

/** Calm, intentional empty state: icon tile, title, and what happens next. */
export function Empty({ title, children, icon = "clock" }: { title?: ReactNode; children?: ReactNode; icon?: IconName }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 12,
        padding: "34px 24px",
        borderRadius: 16,
        border: "1px dashed var(--border-2)",
      }}
    >
      <span style={{ width: 52, height: 52, borderRadius: 17, background: "var(--surface-2)", display: "grid", placeItems: "center", color: "var(--ink-2)" }}>
        <Icon name={icon} size={24} />
      </span>
      {title && <b style={{ fontSize: 15 }}>{title}</b>}
      {children && (
        <p className="tw-cs" style={{ margin: 0, maxWidth: 380 }}>
          {children}
        </p>
      )}
    </div>
  );
}

/** Banner for whole-page states (broker down, failed jobs). */
export function Banner({ kind, children }: { kind: StatusKind; children: ReactNode }) {
  return (
    <div className={`tw-banner ${kind}`} style={{ padding: "14px 18px" }}>
      <StatusIcon kind={kind} label={kind === "ok" ? "OK" : kind === "fail" ? "Problem" : "Warning"} />
      <span>{children}</span>
    </div>
  );
}

export const BROKER_DOWN = (
  <>
    <b>Live portfolio figures are unavailable right now</b> (the broker did not respond). Trades, reasons and rules below are still current. It tries
    again on the next 15-minute run.
  </>
);

// ---------------------------------------------------------------- tables
export function Table({ head, children, minWidth, right = [], className = "" }: { head: ReactNode[]; children: ReactNode; minWidth?: number; right?: number[]; className?: string }) {
  return (
    <div className="tw-scroll">
      <table className={`tw-t ${className}`} style={minWidth ? { minWidth } : undefined}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className={right.includes(i) ? "r" : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- bars and meters
/** Horizontal 0–max bar with value label, optional limit tick (e.g. share of portfolio vs the 10% cap). */
export function Bar({ value, max, label, limit, width = 112, color = "var(--s1)" }: { value: number; max: number; label?: ReactNode; limit?: number; width?: number; color?: string }) {
  const w = clamp((value / max) * 100);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <span className="tw-track" style={{ width, display: "inline-block" }} role="img" aria-label={`${value} of ${max}`}>
        <span className="tw-fill" style={{ width: `${w}%`, background: color }} />
        {limit !== undefined && (
          <span style={{ position: "absolute", top: -3, bottom: -3, width: 2, borderRadius: 2, background: "var(--ink-2)", left: `${clamp((limit / max) * 100)}%` }} />
        )}
      </span>
      {label !== undefined && <span className="n" style={{ fontSize: 12.5 }}>{label}</span>}
    </span>
  );
}

/** Meter: 10px track, ink-2 fill, optional 2px marker with caption (e.g. "floor 5%"). */
export function Meter({ value, max, marker, markerLabel, fill = "var(--ink-2)", label }: { value: number | null; max: number; marker?: number; markerLabel?: string; fill?: string; label: string }) {
  const v = finite(value) ? Number(value) : 0;
  return (
    <div className="vz-meter" role="img" aria-label={label} style={markerLabel ? { marginBottom: 18 } : undefined}>
      <span className="f" style={{ width: `${clamp((v / max) * 100)}%`, background: fill }} />
      {marker !== undefined && (
        <>
          <span className="m" style={{ left: `${clamp((marker / max) * 100)}%` }} />
          {markerLabel && (
            <span className="ml" style={{ left: `${clamp((marker / max) * 100)}%` }}>
              {markerLabel}
            </span>
          )}
        </>
      )}
    </div>
  );
}

/** Day 1/2/3 holding timer. Always pair it with text such as "Day 2 of 3 · sell by Wed". */
export function HoldingTimer({ day, max = 3 }: { day: number; max?: number }) {
  return (
    <span className="tw-timer" role="img" aria-label={`Day ${day} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i + 1 < day ? "f" : i + 1 === day ? "now" : ""} />
      ))}
    </span>
  );
}

/** Stop-loss → target track: entry tick, current-price dot, $ labels under the ends. */
export function StopTargetRange({ stop, target, entry, now, width = 150 }: { stop: number; target: number; entry?: number | null; now?: number | null; width?: number }) {
  const X = (v: number) => clamp(((v - stop) / (target - stop || 1)) * 100);
  return (
    <div style={{ width }} role="img" aria-label={`Stop ${money(stop)}, target ${money(target)}${finite(now) ? `, now ${money(now)}` : ""}`}>
      <div className="tw-rng">
        {finite(entry) && <span className="e" style={{ left: `${X(Number(entry))}%` }} />}
        {finite(now) && <span className="p" style={{ left: `${X(Number(now))}%` }} />}
      </div>
      <div className="tw-rngl">
        <span>{money(stop)}</span>
        <span>{money(target)}</span>
      </div>
    </div>
  );
}

/** Small legend row under a visual. Items: [swatch style, label]. */
export function Key({ items, style }: { items: [CSSProperties, ReactNode][]; style?: CSSProperties }) {
  return (
    <div className="vz-key" style={style}>
      {items.map(([sw, l], i) => (
        <span key={i}>
          <i style={sw} />
          {l}
        </span>
      ))}
    </div>
  );
}

export function SectionTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 className="tw-h2" id={id} style={id ? { scrollMarginTop: 124 } : undefined}>
      {children}
    </h2>
  );
}
