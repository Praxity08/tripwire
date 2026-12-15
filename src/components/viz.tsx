// Data visuals from the Claude Design handoff (generator/viz.py, pages.py). Hand-written SVG/CSS, no chart library.
// Every visual has role="img" with a numeric aria-label, and copes with empty data.
// Colour roles: --s1 portfolio / generic bars, --s2 S&P 500, good/crit gains/losses, brand only for "now" markers.

import type { CSSProperties, ReactNode } from "react";
import { clamp, Delta, Key, money, signedMoney, StatusIcon } from "./ui";

const fx = (v: number) => v.toFixed(1);

// ---------------------------------------------------------------- Sparkline
export function Sparkline({ series, color = "--s1", label, height = 34 }: { series: number[]; color?: string; label: string; height?: number }) {
  const s = series.filter((v) => Number.isFinite(v));
  if (s.length < 2) return null;
  const w = 200;
  const h = height;
  const lo = Math.min(...s, 0);
  const hi = Math.max(...s, 0);
  const rg = hi - lo || 1;
  const pts = s.map((v, i) => [(i / (s.length - 1)) * w, h - 3 - ((v - lo) / rg) * (h - 6)]);
  const d = "M" + pts.map(([x, y]) => `${fx(x)},${fx(y)}`).join(" L");
  const zy = h - 3 - ((0 - lo) / rg) * (h - 6);
  return (
    <svg className="vz-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ height }}>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={`var(${color})`} opacity=".12" />
      <line x1="0" x2={w} y1={fx(zy)} y2={fx(zy)} stroke="var(--ink-3)" strokeWidth="1" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
      <path d={d} fill="none" stroke={`var(${color})`} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

// ---------------------------------------------------------------- 20-trade progress
export function TradeProgress20({ wins, losses, open, target = 20, legend = true }: { wins: number; losses: number; open: number; target?: number; legend?: boolean }) {
  const cells: string[] = [...Array(wins).fill("w"), ...Array(losses).fill("l"), ...Array(open).fill("o")];
  const total = Math.max(target, cells.length);
  while (cells.length < total) cells.push("");
  const togo = Math.max(0, target - wins - losses);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      <div
        className="vz-seg"
        style={{ gridTemplateColumns: `repeat(${total},minmax(0,1fr))` }}
        role="img"
        aria-label={`${wins + losses} of ${target} trades complete: ${wins} won, ${losses} lost, ${open} open`}
      >
        {cells.map((c, i) => (
          <i key={i} className={c} />
        ))}
      </div>
      {legend && (
        <Key
          items={[
            [{ background: "var(--good)" }, `${wins} won`],
            [{ background: "var(--crit)" }, `${losses} lost`],
            [{ boxShadow: "inset 0 0 0 1.5px var(--ink-2)" }, `${open} open`],
            [{ background: "var(--grid)" }, `${togo} to go`],
          ]}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- mini columns (heights in px)
export function MiniColumns({ items, h = 24, label, color = "--s1" }: { items: { label: string; value: number; color?: string }[]; h?: number; label: string; color?: string }) {
  if (!items.length) return null;
  const mx = Math.max(...items.map((i) => Math.abs(i.value))) || 1;
  return (
    <div className="vz-cols" role="img" aria-label={label}>
      {items.map((it, i) => (
        <div key={i}>
          <b style={{ height: Math.max(2, Math.round((Math.abs(it.value) / mx) * h)), background: `var(${it.color ?? color})` }} />
          <span>{it.label}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Tripwire vs S&P bars
export function VsBars({ a, b, an = "Tripwire", bn = "S&P", big = false }: { a: number | null; b: number | null; an?: string; bn?: string; big?: boolean }) {
  if (a === null && b === null) return null;
  const mx = Math.max(Math.abs(a ?? 0), Math.abs(b ?? 0)) || 1;
  const row = (name: string, v: number | null, color: string) => (
    <div style={big ? { gridTemplateColumns: "64px minmax(0,1fr) 60px", fontSize: 12.5 } : undefined}>
      <span>{name}</span>
      <b style={{ width: `${v === null ? 0 : Math.max(2, (Math.abs(v) / mx) * 100)}%`, background: `var(${color})`, height: big ? 10 : 8 }} />
      <span>{v === null ? "—" : `${v >= 0 ? "▲" : "▼"}${Math.abs(v).toFixed(2)}%`}</span>
    </div>
  );
  return (
    <div className="vz-vs" role="img" aria-label={`${an} ${a === null ? "unknown" : a.toFixed(2) + "%"}, ${bn} ${b === null ? "unknown" : b.toFixed(2) + "%"}`} style={big ? { gap: 8 } : undefined}>
      {row(an, a, "--s1")}
      {row(bn, b, "--s2")}
    </div>
  );
}

// ---------------------------------------------------------------- pilot week (Mon–Fri progress)
export function PilotWeek({ days, todayIndex, progress }: { days: string[]; todayIndex: number; progress: number }) {
  return (
    <div style={{ display: "flex", gap: 4 }} role="img" aria-label={`Pilot week: day ${Math.min(days.length, Math.max(1, todayIndex + 1))} of ${days.length}`}>
      {days.map((d, i) => {
        const fill = i < todayIndex ? 100 : i === todayIndex ? clamp(progress * 100) : 0;
        return (
          <div key={d} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ height: 10, borderRadius: 4, background: "var(--grid)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${fill}%`, background: "var(--ink-2)" }} />
            </div>
            <span style={{ fontSize: 10.5, color: i === todayIndex ? "var(--ink)" : "var(--ink-3)", fontWeight: i === todayIndex ? 600 : 400 }}>{d}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- diverging bars
export function DivergingBars({ rows, max, unit = "%", money: isMoney = false }: { rows: { label: string; value: number; open?: boolean }[]; max?: number; unit?: string; money?: boolean }) {
  if (!rows.length) return null;
  const mx = max ?? (Math.max(...rows.map((r) => Math.abs(r.value))) || 1);
  return (
    <div className="vz-div" role="img" aria-label={rows.map((r) => `${r.label} ${isMoney ? signedMoney(r.value) : `${r.value.toFixed(2)}${unit}`}${r.open ? " (open)" : ""}`).join(", ")}>
      {rows.map((r, i) => {
        const w = Math.min((Math.abs(r.value) / mx) * 50, 50);
        return (
          <div className="vz-dr" key={i}>
            <b>{r.label}</b>
            <div className="tr">
              <span className={`${r.value >= 0 ? "bp" : "bn"}${r.open ? " o" : ""}`} style={{ width: `${fx(w)}%` }} />
            </div>
            <span className="v">
              {isMoney ? <span className={`tw-d ${r.value >= 0 ? "up" : "down"}`}>{signedMoney(r.value)}</span> : <Delta v={r.value} suffix={unit} />}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export const ReturnsKey = ({ open = true }: { open?: boolean }) => (
  <Key
    style={{ marginTop: 12 }}
    items={[
      [{ background: "var(--good)" }, "Sold, gain"],
      [{ background: "var(--crit)" }, "Sold, loss"],
      ...(open ? ([[{ background: "var(--good)", opacity: 0.45 }, "Still open"]] as [CSSProperties, ReactNode][]) : []),
    ]}
  />
);

// ---------------------------------------------------------------- donut
export function Donut({ parts, size = 120, th = 14, center, sub, label }: { parts: { color: string; value: number }[]; size?: number; th?: number; center: ReactNode; sub: ReactNode; label: string }) {
  const r = (size - th) / 2;
  const c = 2 * Math.PI * r;
  const tot = parts.reduce((s, p) => s + p.value, 0);
  const offs = parts.reduce<number[]>((acc, p) => [...acc, (acc[acc.length - 1] ?? 0) + (tot ? (p.value / tot) * c : 0)], []);
  const gap = parts.filter((p) => p.value > 0).length > 1 ? 3 : 0;
  return (
    <div className="vz-donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--grid)" strokeWidth={th} />
        {tot > 0 &&
          parts.map((p, i) => {
            const L = (p.value / tot) * c;
            const el = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={`var(${p.color})`}
                strokeWidth={th}
                strokeDasharray={`${Math.max(L - gap, 0.1).toFixed(2)} ${c.toFixed(2)}`}
                strokeDashoffset={(-(i ? offs[i - 1] : 0)).toFixed(2)}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
            return p.value > 0 ? el : null;
          })}
      </svg>
      <div className="c">
        <b>{center}</b>
        <span>{sub}</span>
      </div>
    </div>
  );
}

export function WinLossDonut({ wins, losses, size = 120 }: { wins: number; losses: number; size?: number }) {
  const n = wins + losses;
  return (
    <Donut
      parts={[
        { color: "--good", value: wins },
        { color: "--crit", value: losses },
      ]}
      size={size}
      center={n ? `${Math.round((wins / n) * 100)}%` : "—"}
      sub={n ? `${wins} of ${n} won` : "no trades yet"}
      label={n ? `${wins} winning and ${losses} losing completed trades` : "No completed trades yet"}
    />
  );
}

// ---------------------------------------------------------------- realised P&L waterfall
/** Start $0 → one floating column per closed trade (top N, rest grouped) → realised total. */
export function RealisedWaterfall({ trades, divisor = 1, topN = 3 }: { trades: { label: string; pnl: number }[]; divisor?: number; topN?: number }) {
  if (!trades.length) return null;
  const sorted = [...trades].sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl));
  const steps = sorted.length > topN + 1 ? [...sorted.slice(0, topN), { label: `${sorted.length - topN} other trades`, pnl: sorted.slice(topN).reduce((s, t) => s + t.pnl, 0) }] : sorted;
  const total = trades.reduce((s, t) => s + t.pnl, 0);
  const ends = steps.reduce<number[]>((acc, s) => [...acc, (acc[acc.length - 1] ?? 0) + s.pnl], []);
  const cols = steps.map((s, i) => {
    const a = i ? ends[i - 1] : 0;
    return { ...s, lo: Math.min(a, ends[i]), hi: Math.max(a, ends[i]) };
  });
  const top = Math.max(0, ...cols.map((c) => c.hi), total);
  const bottom = Math.min(0, ...cols.map((c) => c.lo), total);
  const span = (top - bottom) * 1.25 || 1;
  const H = (v: number) => ((v - bottom) / span) * 100;
  const n = cols.length + 2;
  const grid = { gridTemplateColumns: `repeat(${n},minmax(0,1fr))` };
  return (
    <>
      <div className="vz-wf" style={grid} role="img" aria-label={`Realised profit builds from ${steps.map((s) => `${s.label} ${signedMoney(s.pnl / divisor)}`).join(", ")} to ${signedMoney(total / divisor)}`}>
        <div className="vz-wfc">
          <b style={{ bottom: `${H(0)}%`, height: 2, background: "var(--ink-3)" }} />
          <span className="lv" style={{ bottom: `calc(${H(0)}% + 8px)` }}>$0</span>
        </div>
        {cols.map((c, i) => (
          <div className="vz-wfc" key={i}>
            <b style={{ bottom: `${H(c.lo)}%`, height: `${Math.max(H(c.hi) - H(c.lo), 0.8)}%`, background: c.pnl >= 0 ? "var(--good)" : "var(--crit)" }} />
            <span className="lv" style={{ bottom: `calc(${H(c.hi)}% + 6px)` }}>{signedMoney(c.pnl / divisor)}</span>
          </div>
        ))}
        <div className="vz-wfc">
          <b style={{ bottom: `${H(Math.min(0, total))}%`, height: `${Math.max(Math.abs(H(total) - H(0)), 0.8)}%`, background: "var(--ink)" }} />
          <span className="lv" style={{ bottom: `calc(${H(Math.max(0, total))}% + 6px)` }}>{signedMoney(total / divisor)}</span>
        </div>
      </div>
      <div className="vz-wfl" style={grid}>
        <span>Start</span>
        {cols.map((c, i) => (
          <span key={i}>{c.label}</span>
        ))}
        <span>Realised</span>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- horizontal bar list
export function HBarList({ rows, format = (v: number) => money(v), max, color = "--s1", label }: { rows: { label: ReactNode; value: number; color?: string }[]; format?: (v: number) => ReactNode; max?: number; color?: string; label: string }) {
  if (!rows.length) return null;
  const mx = max ?? (Math.max(...rows.map((r) => r.value)) || 1);
  return (
    <div className="vz-hb" role="img" aria-label={label}>
      {rows.map((r, i) => (
        <div className="vz-hbr" key={i}>
          <span>{r.label}</span>
          <div className="t">
            <i style={{ width: `${fx(clamp((r.value / mx) * 100))}%`, background: `var(${r.color ?? color})` }} />
          </div>
          <span className="v">{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** 64px won/lost stacked mini bar. */
export function WinLossMini({ wins, losses }: { wins: number; losses: number }) {
  if (wins + losses === 0) return <span className="vz-mini-wl" role="img" aria-label="No trades yet" />;
  return (
    <span className="vz-mini-wl" role="img" aria-label={`${wins} won, ${losses} lost`}>
      <i style={{ width: `${(wins / (wins + losses)) * 100}%`, background: "var(--good)" }} />
      <i style={{ width: `${(losses / (wins + losses)) * 100}%`, background: "var(--crit)" }} />
    </span>
  );
}

// ---------------------------------------------------------------- trust shift (old → new on 0.2–1.5)
export function TrustShift({ from, to, lo = 0.2, hi = 1.5 }: { from: number; to: number; lo?: number; hi?: number }) {
  const X = (v: number) => clamp(((v - lo) / (hi - lo)) * 100);
  const a = Math.min(from, to);
  const b = Math.max(from, to);
  return (
    <div style={{ position: "relative", height: 34, margin: "4px 0 2px" }} role="img" aria-label={`Moved from ${from.toFixed(2)} to ${to.toFixed(2)} on a ${lo} to ${hi} scale`}>
      <span style={{ position: "absolute", left: 0, right: 0, top: 12, height: 6, borderRadius: 999, background: "var(--grid)" }} />
      <span style={{ position: "absolute", left: `${X(a)}%`, width: `${X(b) - X(a)}%`, top: 12, height: 6, background: to < from ? "var(--crit)" : "var(--good)" }} />
      <span style={{ position: "absolute", left: `${X(from)}%`, top: 8, width: 14, height: 14, marginLeft: -7, borderRadius: "50%", border: "2px solid var(--ink-2)", boxSizing: "border-box", background: "var(--surface)" }} />
      <span style={{ position: "absolute", left: `${X(to)}%`, top: 8, width: 14, height: 14, marginLeft: -7, borderRadius: "50%", background: "var(--ink)" }} />
      <span style={{ position: "absolute", left: 0, top: 24, fontSize: 10.5, color: "var(--ink-3)" }}>{lo}</span>
      <span style={{ position: "absolute", right: 0, top: 24, fontSize: 10.5, color: "var(--ink-3)" }}>{hi}</span>
    </div>
  );
}

// ---------------------------------------------------------------- rule versions on the week strip
export function RuleWeek({ days, versions }: { days: string[]; versions: { v: string; pos: number; when: string; current: boolean }[] }) {
  const X = (d: number) => clamp((d / days.length) * 100);
  return (
    <div style={{ position: "relative", height: 64, marginBottom: 14 }} role="img" aria-label={`Rule versions this week: ${versions.map((v) => `${v.v} ${v.when}`).join(", ")}`}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 26, height: 6, borderRadius: 999, background: "var(--grid)" }} />
      {days.map((d, i) => (
        <span key={d} style={{ position: "absolute", left: `${X(i)}%`, top: 44, fontSize: 10.5, color: "var(--ink-3)" }}>
          {d}
        </span>
      ))}
      {versions.map((v, i) => (
        <span key={v.v} style={{ display: "contents" }}>
          <span
            style={{
              position: "absolute",
              left: `calc(${X(v.pos)}% + ${v.pos <= 0.05 ? 0 : -18}px)`,
              top: 14 + (i % 2 && versions.length > 3 ? 0 : 0),
              height: 30,
              minWidth: 36,
              padding: "0 8px",
              boxSizing: "border-box",
              borderRadius: 10,
              background: v.current ? "var(--ink)" : "var(--surface-3)",
              color: v.current ? "var(--page)" : "var(--ink-2)",
              fontFamily: "var(--mono)",
              fontSize: 11.5,
              fontWeight: 600,
              display: "grid",
              placeItems: "center",
            }}
          >
            {v.v}
          </span>
          {/* Time label only where it can't collide: the current version, or one with room before the next. */}
          {(v.current || (versions[i + 1] ? versions[i + 1].pos - v.pos >= 1.4 : true)) && (
            <span className="tw-hm" style={{ position: "absolute", left: `calc(${X(v.pos)}% + ${v.pos <= 0.05 ? 44 : 26}px)`, top: 0, fontSize: 10.5, color: "var(--ink-2)", whiteSpace: "nowrap" }}>
              {v.when}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- funnel
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const mx = Math.max(...steps.map((s) => s.value), 1);
  return (
    <div role="img" aria-label={steps.map((s) => `${s.label} ${s.value}`).join(", ")}>
      {steps.map((s, i) => (
        <div key={s.label}>
          {i > 0 && (
            <div className="tw-conv">
              ↓ {steps[i - 1].value ? `${Math.round((s.value / steps[i - 1].value) * 100)}% continue` : "—"}
            </div>
          )}
          <div className="tw-fr">
            <span className="l">{s.label}</span>
            <span className="c">{s.value}</span>
            <div className="tw-fb" style={{ width: `${s.value ? Math.max((s.value / mx) * 100, 2) : 0}%`, minWidth: s.value ? 6 : 0 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- signals vs the threshold
export function SignalStrip({ signals, threshold, note }: { signals: { ticker: string; score: number; bought: boolean }[]; threshold: number; note?: ReactNode }) {
  const scores = signals.map((s) => s.score);
  const lo = Math.min(0.2, ...scores.map((s) => Math.floor(s * 10) / 10));
  const hi = Math.max(0.6, ...scores.map((s) => Math.ceil(s * 10) / 10));
  const X = (v: number) => clamp(((v - lo) / (hi - lo)) * 100);
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-9; t += 0.1) ticks.push(Math.round(t * 10) / 10);
  const sorted = [...signals].sort((a, b) => a.score - b.score);
  return (
    <>
      <div className="vz-strip" role="img" aria-label={`Scores of ${signals.length} signals against the ${threshold.toFixed(2)} threshold: ${sorted.map((s) => `${s.ticker} ${s.score.toFixed(2)}${s.bought ? " bought" : ""}`).join(", ")}`}>
        <span className="below" style={{ width: `${fx(X(threshold))}%` }} />
        <span className="ax" />
        <span className="th" style={{ left: `${fx(X(threshold))}%` }} />
        <span className="thl" style={{ left: `${fx(X(threshold))}%` }}>
          Threshold {threshold.toFixed(2)}
        </span>
        {ticks
          .filter((t) => Math.abs(t - threshold) > 0.04)
          .map((t) => (
            <span key={t} className="tick" style={{ left: `${fx(X(t))}%` }}>
              {t.toFixed(1)}
            </span>
          ))}
        {sorted.map((s, i) => (
          <span key={`${s.ticker}-${i}`} style={{ display: "contents" }}>
            <span className={`vz-dot ${s.bought ? "buy" : "skip"}`} style={{ left: `${fx(X(s.score))}%` }} />
            <span className="vz-dl" style={{ left: `${fx(X(s.score))}%`, top: i % 2 === 0 ? 14 : 90 }}>
              <b>{s.ticker}</b>
              <span>{s.score.toFixed(2)}</span>
            </span>
          </span>
        ))}
      </div>
      <div className="vz-key" style={{ marginTop: 6 }}>
        <span>
          <i style={{ background: "var(--ink)", borderRadius: "50%" }} />
          Bought
        </span>
        <span>
          <i style={{ border: "2px solid var(--ink-2)", borderRadius: "50%", boxSizing: "border-box" }} />
          Not bought
        </span>
        {note && <span>{note}</span>}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- score strip + gauge
export const FACTOR_ROWS: [string, string][] = [
  ["impact", "Impact"],
  ["surprise", "Surprise"],
  ["confidence", "Confidence"],
  ["source_trust", "Source trust"],
  ["freshness", "Freshness"],
  ["room_to_move", "Room to move"],
  ["market_confirmation", "Market confirmation"],
  ["market_regime", "Market regime"],
];

/** 8 factors on a shared 0–1.5 scale with a ×1.00 line, then the score gauge against the threshold. */
export function ScoreStrip({
  factors,
  bonus,
  bonusNote,
  score,
  threshold,
  outcome,
}: {
  factors: { name: string; value: number | null }[];
  bonus: number;
  bonusNote?: string;
  score: number;
  threshold: number;
  outcome?: ReactNode;
}) {
  const cleared = score >= threshold;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginBottom: 8 }}>
        <b style={{ fontSize: 14 }}>Score breakdown</b>
        <span className="tw-faint" style={{ fontSize: 12 }}>
          8 factors, multiplied
        </span>
      </div>
      <div className="tw-legend" style={{ fontSize: 11.5, marginBottom: 6, gap: 14 }}>
        <span>
          <i style={{ background: "var(--ink-3)" }} />
          Holds back
        </span>
        <span>
          <i style={{ background: "var(--ink)" }} />
          Pushes up (above ×1.00)
        </span>
      </div>
      {factors.map((f) => {
        const v = f.value ?? 0;
        return (
          <div className="tw-sr" key={f.name}>
            <span>{f.name}</span>
            <div className="tw-strk" role="img" aria-label={`${f.name} ×${f.value === null ? "unknown" : v.toFixed(2)}`}>
              <span className="lo" style={{ width: `${fx((Math.min(v, 1) / 1.5) * 100)}%` }} />
              {v > 1 && <span className="hi" style={{ left: "66.67%", width: `${fx((Math.min(v - 1, 0.5) / 1.5) * 100)}%` }} />}
              <span className="one" />
            </div>
            <span className="v">{f.value === null ? "—" : `×${v.toFixed(2)}`}</span>
          </div>
        );
      })}
      <div className="tw-sr" style={{ borderTop: "1px dashed var(--grid)", marginTop: 6, paddingTop: 10 }}>
        <span>Second-source bonus</span>
        <span className="tw-faint" style={{ fontSize: 12 }}>
          {bonusNote ?? (bonus > 0 ? "A second source confirmed the news" : "No second source")}
        </span>
        <span className="v">+{bonus.toFixed(2)}</span>
      </div>
      <div className="tw-gauge" role="img" aria-label={`Score ${score.toFixed(2)} against threshold ${threshold.toFixed(2)}`}>
        <span className="f" style={{ width: `${clamp(score * 100)}%` }} />
        <span className="th" style={{ left: `${clamp(threshold * 100)}%` }} />
        <span className="thl" style={{ left: `${clamp(threshold * 100)}%` }}>
          Threshold {threshold.toFixed(2)}
        </span>
        <span className="sc" style={{ left: `${clamp(score * 100, 6, 94)}%` }}>
          Score {score.toFixed(2)}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
        <StatusIcon kind={cleared ? "ok" : "fail"} label={cleared ? "Cleared" : "Below threshold"} />
        <span>
          {outcome ?? (
            <>
              {cleared ? "Cleared" : "Missed"} the threshold by <b className="n">{Math.abs(score - threshold).toFixed(2)}</b>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- tonight's schedule (IST)
export interface ScheduleLane {
  name: string;
  /** hours since 00:00 IST of the evening (values past 24 are after midnight) */
  runs?: { at: number; done: boolean }[];
  /** for the intraday cycle: a tick every 15 minutes between these hours */
  ticks?: { from: number; to: number; every: number };
}

export function ScheduleStrip({ lanes, now, start = 17, end = 28, marketFrom = 20, marketTo = 26.5 }: { lanes: ScheduleLane[]; now: number | null; start?: number; end?: number; marketFrom?: number; marketTo?: number }) {
  const X = (h: number) => clamp(((h - start) / (end - start)) * 100);
  const hhmm = (h: number) => `${String(Math.floor(h) % 24).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
  const band = <span className="vz-band" style={{ left: `${fx(X(marketFrom))}%`, width: `${fx(X(marketTo) - X(marketFrom))}%` }} />;
  const nowLine = now !== null && now >= start && now <= end ? <span className="vz-now" style={{ left: `${fx(X(now))}%`, top: -4, bottom: -4 }} /> : null;
  const axis: number[] = [];
  for (let h = Math.ceil(start / 2) * 2; h <= end; h += 2) axis.push(h);
  return (
    <>
      <div className="vz-sch" role="img" aria-label={`Tonight's jobs on an IST timeline, ${hhmm(start)} to ${hhmm(end)}`}>
        <span />
        <div style={{ position: "relative", height: 18 }}>
          <span className="tw-hm" style={{ position: "absolute", right: `${fx(100 - X(marketTo))}%`, fontSize: 10.5, color: "var(--ink-2)", top: 0 }}>
            US market open
          </span>
          {nowLine && (
            <span style={{ position: "absolute", top: 0, left: `${fx(X(now!))}%`, marginLeft: 6, fontFamily: "var(--mono)", fontSize: 10.5, fontWeight: 600, color: "var(--brand)", whiteSpace: "nowrap" }}>
              now {hhmm(now!)}
            </span>
          )}
        </div>
        {lanes.map((l) => (
          <span key={l.name} style={{ display: "contents" }}>
            <span className="nm">{l.name}</span>
            <div className="ln">
              {band}
              {l.runs?.map((r, i) => (
                <span key={i} className={`mk${r.done ? "" : " next"}`} style={{ left: `${fx(X(r.at))}%` }} />
              ))}
              {l.ticks &&
                Array.from({ length: Math.floor((l.ticks.to - l.ticks.from) / l.ticks.every) + 1 }, (_, i) => l.ticks!.from + i * l.ticks!.every).map((h) => (
                  <span key={h} className={`tk${now !== null && h <= now ? "" : " next"}`} style={{ left: `${X(h).toFixed(2)}%` }} />
                ))}
              {nowLine}
            </div>
          </span>
        ))}
        <span />
        <div className="vz-axis">
          {axis.map((h) => (
            <span key={h} style={{ left: `${fx(X(h))}%` }}>
              {hhmm(h)}
            </span>
          ))}
        </div>
      </div>
      <Key
        style={{ marginTop: 8 }}
        items={[
          [{ background: "var(--good)", borderRadius: "50%" }, "Ran OK"],
          [{ border: "2px solid var(--ink-2)", borderRadius: "50%", boxSizing: "border-box" }, "Next run"],
          [{ background: "var(--surface-2)" }, "US market open, 20:00–02:30"],
        ]}
      />
    </>
  );
}

// ---------------------------------------------------------------- week timeline (Gantt)
export interface WeekBar {
  kind: "held" | "left" | "done";
  /** positions in session units: 0 = start of the first pilot session, 5 = end of the last */
  a: number;
  b: number;
  text?: string;
}
export interface WeekRow {
  ticker: string;
  sub?: string;
  bars: WeekBar[];
}

export function WeekTimeline({ days, todayIndex, now, nowLabel, rows }: { days: string[]; todayIndex: number; now: number | null; nowLabel?: string; rows: WeekRow[] }) {
  const n = days.length;
  const P = (v: number) => clamp((v / n) * 100);
  return (
    <>
      <div className="vz-wk" role="img" aria-label={`Holding timeline, ${days[0]} to ${days[n - 1]}: ${rows.map((r) => `${r.ticker} ${r.sub ?? ""}`).join(", ")}`} style={{ marginTop: 24, gridTemplateColumns: `72px repeat(${n},minmax(0,1fr))` }}>
        <span />
        {days.map((d, i) => (
          <span key={d} className={`hd${i === todayIndex ? " today" : ""}`}>
            {d}
          </span>
        ))}
        {rows.map((r) => (
          <span key={r.ticker + (r.sub ?? "")} style={{ display: "contents" }}>
            <div className="rl">
              <b>{r.ticker}</b>
              {r.sub && (
                <span className="tw-faint tw-hm" style={{ fontSize: 11 }}>
                  {r.sub}
                </span>
              )}
            </div>
            <div className="lane" style={{ gridColumn: `2/${n + 2}`, backgroundSize: `${100 / n}% 100%` }}>
              {r.bars.map((b, i) => (
                <span key={i} className={`vz-bar ${b.kind}`} style={{ left: `calc(${P(b.a).toFixed(2)}% + 2px)`, width: `calc(${Math.max(P(b.b) - P(b.a), 1).toFixed(2)}% - 4px)` }}>
                  {b.text}
                </span>
              ))}
            </div>
          </span>
        ))}
        {now !== null && (
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, display: "grid", gridTemplateColumns: "inherit", pointerEvents: "none" }}>
            <div style={{ gridColumn: `2/${n + 2}`, position: "relative" }}>
              <span className="vz-now" style={{ left: `${P(now).toFixed(2)}%` }} />
              <span className="vz-nowl" style={{ left: `${P(now).toFixed(2)}%` }}>
                {nowLabel ?? "now"}
              </span>
            </div>
          </div>
        )}
      </div>
      <Key
        style={{ marginTop: 14 }}
        items={[
          [{ background: "var(--ink)" }, "Held so far"],
          [{ border: "1.5px dashed var(--border-2)", background: "transparent" }, "Time left before the 3-day sell"],
          [{ background: "var(--surface-3)" }, "Sold"],
          [{ background: "var(--brand)", width: 3 }, "Now"],
        ]}
      />
    </>
  );
}

/** A small row of filled cells, e.g. "5 of 5 jobs ran" or "10 of 10 trades have a reason". */
export function Cells({ total, filled, label, w = 9, color = "var(--good)" }: { total: number; filled: number; label: string; w?: number; color?: string }) {
  return (
    <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }} role="img" aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} style={{ width: w, height: 8, borderRadius: 2, background: i < filled ? color : "var(--grid)" }} />
      ))}
    </div>
  );
}
