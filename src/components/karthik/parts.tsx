// Small pieces used only by the Investment head page (tripwire-handoff pages.py → investment_head()).

import type { ReactNode } from "react";
import { clamp, Delta } from "../ui";
import type { ScheduleLane } from "../viz";
import { WinLossMini } from "../viz";

/** 48px centred diverging bar + "▲ 0.8 pts" for the "what we missed" columns. */
export function MiniDiverge({ v, max = 3 }: { v: number | null; max?: number }) {
  if (v === null || !Number.isFinite(v)) return <span className="tw-faint">Pending</span>;
  const w = clamp((Math.abs(v) / max) * 50, 2, 50);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
      <span style={{ position: "relative", width: 48, height: 6, borderRadius: 999, background: "var(--grid)", display: "inline-block" }} role="img" aria-label={`${v.toFixed(1)} points vs the S&P 500`}>
        <i
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            borderRadius: 999,
            background: v >= 0 ? "var(--good)" : "var(--crit)",
            left: v >= 0 ? "50%" : `${50 - w}%`,
            width: `${w}%`,
          }}
        />
      </span>
      <Delta v={v} dp={1} suffix=" pts" />
    </span>
  );
}

/** Source trust row: name, won/lost mini bar, trust bar on 0.2–1.5 with a 1.0 tick. */
export function TrustRow({ name, trust, n, wins, losses }: { name: string; trust: number; n: number; wins: number; losses: number }) {
  const P = (v: number) => clamp(((v - 0.2) / 1.3) * 100);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr) 44px", gap: 14, alignItems: "center", padding: "11px 0", borderBottom: "1px solid var(--grid)" }}>
      <div>
        <div style={{ fontWeight: 500 }}>{name}</div>
        <div className="tw-mute" style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <WinLossMini wins={wins} losses={losses} />
          {n ? (
            <span>
              {n} trades · <span className="up">{wins} won</span> · <span className="down">{losses} lost</span>
            </span>
          ) : (
            <span className="tw-faint">No trades yet</span>
          )}
        </div>
      </div>
      <div className="tw-track" role="img" aria-label={`Trust ${trust.toFixed(2)} on a 0.2 to 1.5 scale`}>
        <div className="tw-fill" style={{ width: `${P(trust).toFixed(0)}%`, background: "var(--s1)" }} />
        <span style={{ position: "absolute", left: `${P(1).toFixed(1)}%`, top: -4, bottom: -4, width: 2, background: "var(--ink-2)", borderRadius: 2 }} />
      </div>
      <b className="n" style={{ textAlign: "right" }}>
        {trust.toFixed(2)}
      </b>
    </div>
  );
}

/** Rule tile in the "Rules in force" grid. */
export function RuleTile({ k, v, note, visual }: { k: string; v: ReactNode; note: ReactNode; visual?: ReactNode }) {
  return (
    <div className="tw-rule theme-fade">
      <span className="k">{k}</span>
      <span className="v">{v}</span>
      <span className="nt">{note}</span>
      {visual && <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>{visual}</div>}
    </div>
  );
}

/** A labelled fact box inside an expanded trade row. */
export function Fact({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`tw-fact ${className}`}>
      <small>{label}</small>
      <b>{children}</b>
    </div>
  );
}

/** IST time without the trailing " IST" (the column header says IST). */
export const noIst = (s: string) => s.replace(/ IST$/, "");

/** Current IST time as hours since 00:00 of the evening (after-midnight hours run past 24). */
export function istEveningHour(now = new Date()) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const h = Number(p.find((x) => x.type === "hour")?.value ?? 0) % 24;
  const m = Number(p.find((x) => x.type === "minute")?.value ?? 0);
  const v = h + m / 60;
  return v < 12 ? v + 24 : v;
}

/** Each scheduled job's IST evening hour, from .github/workflows/cron.yml. */
const SCHEDULE: { job: string; name: string; at: number }[] = [
  { job: "premarket_scan", name: "Premarket scan", at: 18 },
  { job: "daily_report", name: "Daily report", at: 19 },
  { job: "open_entries", name: "Open entries", at: 20.25 },
  { job: "forced_exits", name: "Forced exits", at: 25.75 },
  { job: "daily_review", name: "Daily review", at: 27.25 },
];

/** Lanes for ScheduleStrip: a run counts as done when that job last ran within ~20 h and its time has passed tonight. */
export function scheduleLanes(jobs: readonly { job: string; started_at: string | Date | null }[], now = new Date()): { lanes: ScheduleLane[]; nowH: number } {
  const nowH = istEveningHour(now);
  const ran = (job: string) => {
    const t = jobs.find((j) => j.job === job)?.started_at;
    return !!t && now.getTime() - new Date(t).getTime() < 20 * 3_600_000;
  };
  const lanes: ScheduleLane[] = SCHEDULE.map((s) => ({ name: s.name, runs: [{ at: s.at, done: ran(s.job) && s.at <= nowH }] }));
  lanes.splice(3, 0, {
    name: "Intraday cycle",
    ...(ran("intraday_cycle") ? { ticks: { from: 20.5, to: 26.25, every: 0.25 } } : { runs: [{ at: 20.5, done: false }] }),
  });
  return { lanes, nowH };
}
