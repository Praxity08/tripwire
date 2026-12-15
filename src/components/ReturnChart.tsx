"use client";

// Portfolio vs S&P 500 (SPY), both as % return since the pilot started. One axis, two series, 2px lines,
// end dots + labels, a legend, a crosshair tooltip and a "View as table" fallback.
// Overnight gaps between US sessions are shaded and the lines break across them.

import { useMemo, useRef, useState } from "react";
import { Icon } from "./icons";

export interface Point {
  t: string;
  portfolio: number;
  spy: number | null;
}

const GAP_SLOTS = 3; // width of an overnight gap, in 15-minute slots
const fmtT = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour12: false, ...opts }).format(new Date(iso));
const full = (iso: string) => fmtT(iso, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/,? (\d\d:\d\d)$/, ", $1");
const hm = (iso: string) => fmtT(iso, { hour: "2-digit", minute: "2-digit" });
const dayHm = (iso: string) => `${fmtT(iso, { weekday: "short" })} ${hm(iso)}`;
const sp = (v: number | null) => (v === null || !Number.isFinite(v) ? "—" : `${v >= 0 ? "▲" : "▼"}${Math.abs(v).toFixed(2)}%`);

function layout(data: Point[]) {
  // x position per point, inserting a gap after any jump of more than 2 hours (market closed).
  const xs: number[] = [];
  const runs: [number, number][] = [];
  const gaps: [number, number][] = [];
  let x = 0;
  let runStart = 0;
  data.forEach((d, i) => {
    if (i > 0) {
      const dt = (new Date(d.t).getTime() - new Date(data[i - 1].t).getTime()) / 3_600_000;
      if (dt > 2) {
        runs.push([runStart, i]);
        gaps.push([x, x + GAP_SLOTS]);
        x += GAP_SLOTS;
        runStart = i;
      } else x += 1;
    }
    xs.push(x);
  });
  runs.push([runStart, data.length]);
  return { xs, runs, gaps, xmax: Math.max(x, 1) };
}

function Svg({ data, w, h, compact, name, hover, setHover }: { data: Point[]; w: number; h: number; compact: boolean; name: string; hover: number | null; setHover: (i: number | null) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const [padL, padR, padT, padB] = compact ? [34, 74, 12, 30] : [40, 100, 14, 34];
  const fs = 11;
  const { xs, runs, gaps, xmax } = useMemo(() => layout(data), [data]);
  const vals = data.flatMap((d) => [d.portfolio, d.spy ?? d.portfolio]);
  const step = compact ? 0.2 : 0.1;
  let ymin = Math.floor(Math.min(0, ...vals) / step) * step;
  let ymax = Math.ceil(Math.max(0, ...vals) / step) * step;
  if (ymax - ymin < 0.4) {
    ymax += 0.2;
    ymin -= 0.2;
  }
  // keep about 6 gridlines whatever the range
  const gstep = Math.max(step, Math.ceil((ymax - ymin) / 6 / step) * step);
  ymin = Math.floor(ymin / gstep) * gstep;
  ymax = Math.ceil(ymax / gstep) * gstep;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const X = (x: number) => padL + (x / xmax) * pw;
  const Y = (y: number) => padT + ((ymax - y) / (ymax - ymin || 1)) * ph;
  const ticks: number[] = [];
  for (let y = ymin; y <= ymax + 1e-9; y += gstep) ticks.push(Math.round(y * 1000) / 1000);
  const path = (key: "portfolio" | "spy") =>
    runs
      .map(([a, b]) => {
        const pts = data.slice(a, b).flatMap((d, j) => (d[key] === null ? [] : [`${X(xs[a + j]).toFixed(1)},${Y(d[key] as number).toFixed(1)}`]));
        return pts.length ? "M" + pts.join(" L") : "";
      })
      .join(" ");
  const last = data[data.length - 1];
  const lastSpy = [...data].reverse().find((d) => d.spy !== null)?.spy ?? null;
  const ends = [
    { y: Y(last.portfolio), v: last.portfolio, c: "--s1", l: name },
    ...(lastSpy !== null ? [{ y: Y(lastSpy), v: lastSpy, c: "--s2", l: "S&P 500" }] : []),
  ];
  if (ends.length === 2 && Math.abs(ends[0].y - ends[1].y) < 30) {
    const [a, b] = ends[0].y < ends[1].y ? [ends[0], ends[1]] : [ends[1], ends[0]];
    const mid = (a.y + b.y) / 2;
    a.y = mid - 15;
    b.y = mid + 15;
  }
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * w;
    const xv = ((px - padL) / pw) * xmax;
    let best = 0;
    xs.forEach((x, i) => {
      if (Math.abs(x - xv) < Math.abs(xs[best] - xv)) best = i;
    });
    setHover(best);
  };
  const hp = hover !== null ? data[hover] : null;
  const hx = hover !== null ? X(xs[hover]) : 0;
  const [tw, th] = compact ? [132, 58] : [156, 62];
  const tx = hx - tw - 12 < padL ? hx + 12 : hx - tw - 12;
  const labels: [number, string, "start" | "end"][] = [[0, dayHm(data[0].t), "start"]];
  if (!compact) {
    runs.slice(1).forEach(([a]) => {
      labels.push([xs[a - 1], hm(data[a - 1].t), "end"]);
      labels.push([xs[a], dayHm(data[a].t), "start"]);
    });
  }
  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`${name} ${sp(last.portfolio)} versus S&P 500 ${sp(lastSpy)}, percent return since start`}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      style={{ touchAction: "pan-y" }}
    >
      {ticks.map((y) => {
        const zero = Math.abs(y) < 1e-9;
        return (
          <g key={y}>
            <line x1={padL} x2={w - padR + 8} y1={Y(y)} y2={Y(y)} stroke={`var(${zero ? "--ink-3" : "--grid"})`} strokeWidth="1" strokeDasharray={zero ? "3 3" : undefined} />
            <text x={padL - 8} y={Y(y) + 3.5} textAnchor="end" fontSize={fs} fill="var(--ink-2)">
              {zero ? "0%" : `${y > 0 ? "+" : "−"}${Math.abs(y).toFixed(gstep < 0.1 ? 2 : 1)}%`}
            </text>
          </g>
        );
      })}
      {gaps.map(([a, b], i) => (
        <rect key={i} x={X(a) + 4} y={padT} width={Math.max(X(b) - X(a) - 8, 2)} height={ph} rx="4" fill="var(--surface-2)" />
      ))}
      {labels.map(([x, t, anc], i) => (
        <text key={i} x={X(x)} y={h - 10} textAnchor={anc} fontSize={fs} fill="var(--ink-2)">
          {t}
        </text>
      ))}
      <text x={X(xmax)} y={h - 10} textAnchor="end" fontSize={fs} fill="var(--ink)" fontWeight="600">
        {compact ? dayHm(last.t) : `${hm(last.t)} latest`}
      </text>
      <path d={path("spy")} fill="none" stroke="var(--s2)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <path d={path("portfolio")} fill="none" stroke="var(--s1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {ends.map((e) => (
        <g key={e.c}>
          <circle cx={X(xmax)} cy={Y(e.v)} r="4" fill={`var(${e.c})`} />
          <text x={X(xmax) + 10} y={e.y - 2} fontSize={fs + 1} fontWeight="700" fill="var(--ink)">
            {sp(e.v)}
          </text>
          <text x={X(xmax) + 10} y={e.y + 12} fontSize={fs - 0.5} fill="var(--ink-2)">
            {e.l}
          </text>
        </g>
      ))}
      {hp && (
        <g pointerEvents="none">
          <line x1={hx} x2={hx} y1={padT} y2={padT + ph} stroke="var(--ink-3)" strokeWidth="1" strokeDasharray="2 3" />
          <circle cx={hx} cy={Y(hp.portfolio)} r="4.5" fill="var(--s1)" stroke="var(--surface)" strokeWidth="2" />
          {hp.spy !== null && <circle cx={hx} cy={Y(hp.spy)} r="4.5" fill="var(--s2)" stroke="var(--surface)" strokeWidth="2" />}
          <rect x={tx} y={padT + 4} width={tw} height={th} rx="10" fill="var(--surface)" stroke="var(--border-2)" />
          <text x={tx + 10} y={padT + 22} fontSize={fs} fill="var(--ink-2)">
            {full(hp.t)}
          </text>
          <circle cx={tx + 14} cy={padT + 37} r="3.5" fill="var(--s1)" />
          <text x={tx + 23} y={padT + 41} fontSize={fs + 0.5} fill="var(--ink)">
            {name} <tspan fontWeight="600">{sp(hp.portfolio)}</tspan>
          </text>
          <circle cx={tx + 14} cy={padT + 54} r="3.5" fill="var(--s2)" />
          <text x={tx + 23} y={padT + 58} fontSize={fs + 0.5} fill="var(--ink)">
            S&amp;P 500 <tspan fontWeight="600">{sp(hp.spy)}</tspan>
          </text>
        </g>
      )}
    </svg>
  );
}

export default function ReturnChart({ data, portfolioLabel = "Tripwire" }: { data: Point[]; portfolioLabel?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (data.length < 2) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 12, padding: "34px 24px", borderRadius: 16, border: "1px dashed var(--border-2)" }}>
        <span style={{ width: 52, height: 52, borderRadius: 17, background: "var(--surface-2)", display: "grid", placeItems: "center", color: "var(--ink-2)" }}>
          <Icon name="clock" size={24} />
        </span>
        <b style={{ fontSize: 15 }}>The chart fills in during market hours</b>
        <p className="tw-cs" style={{ margin: 0, maxWidth: 380 }}>
          Tripwire records the portfolio and the S&amp;P 500 every 15 minutes while the US market is open (about 20:00–02:30 IST).
        </p>
      </div>
    );
  }
  // Table view: on-the-hour rows plus the last point of each session.
  const rows = data.filter((d, i) => {
    const next = data[i + 1];
    const endOfRun = !next || new Date(next.t).getTime() - new Date(d.t).getTime() > 2 * 3_600_000;
    return hm(d.t).endsWith(":00") || endOfRun;
  });
  return (
    <div>
      <div className="tw-chart tw-hm">
        <Svg data={data} w={780} h={290} compact={false} name={portfolioLabel} hover={hover} setHover={setHover} />
      </div>
      <div className="tw-chart tw-sm">
        <Svg data={data} w={360} h={230} compact name={portfolioLabel} hover={hover} setHover={setHover} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
        <div className="tw-legend">
          <span>
            <i style={{ background: "var(--s1)" }} />
            {portfolioLabel}
          </span>
          <span>
            <i style={{ background: "var(--s2)" }} />
            S&amp;P 500 (SPY)
          </span>
        </div>
        <details className="tw-dt">
          <summary>
            View as table <Icon name="chev" size={14} sw={2} />
          </summary>
          <div className="tw-scroll" style={{ marginTop: 12 }}>
            <table className="tw-t" style={{ minWidth: 360 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "50%" }}>
                    Time (IST)
                  </th>
                  <th scope="col" className="r" style={{ width: "25%" }}>
                    {portfolioLabel}
                  </th>
                  <th scope="col" className="r" style={{ width: "25%" }}>
                    S&amp;P 500
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.t}>
                    <th scope="row">{full(d.t)}</th>
                    <td className="r">{sp(d.portfolio)}</td>
                    <td className="r">{sp(d.spy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
  );
}
