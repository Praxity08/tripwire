// Slow-moving market backdrop (grid, candlesticks, price lines). Purely decorative, server-rendered,
// generated from fixed seeds so server and client markup always match (no hydration mismatch).
// Each band draws its pattern twice across a 200%-wide strip, so translateX(-50%) loops with no seam.

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = (sd: number) => {
    const u = Math.max(next(), 1e-9);
    const v = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * sd;
  };
  return { next, gauss };
}

/** Random walk corrected so it ends where it starts. */
function loopWalk(n: number, seed: number, vol: number) {
  const r = rng(seed);
  const xs = [0];
  for (let i = 1; i < n; i++) xs.push(xs[i - 1] + r.gauss(vol));
  const end = xs[n - 1];
  return xs.map((x, i) => x - (end * i) / (n - 1));
}

const f = (v: number) => v.toFixed(0);

function BandLine({ seed, color, w = 2400, h = 200 }: { seed: number; color: string; w?: number; h?: number }) {
  const half = loopWalk(60, seed, 1);
  const lo = Math.min(...half);
  const hi = Math.max(...half);
  const ys = half.map((v) => h - 20 - ((v - lo) / (hi - lo || 1)) * (h - 40));
  const pts = [...ys.map((y, i) => [(i * (w / 2)) / 59, y]), ...ys.map((y, i) => [w / 2 + (i * (w / 2)) / 59, y])];
  const d = "M" + pts.map(([x, y]) => `${f(x)},${f(y)}`).join(" L");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={`var(${color})`} opacity=".18" />
      <path d={d} fill="none" stroke={`var(${color})`} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function BandCandles({ seed, w = 2400, h = 180 }: { seed: number; w?: number; h?: number }) {
  const half = loopWalk(48, seed + 1, 1);
  const lo = Math.min(...half) - 1.5;
  const hi = Math.max(...half) + 1.5;
  const Y = (v: number) => h - 10 - ((v - lo) / (hi - lo)) * (h - 20);
  const step = w / 2 / 48;
  const out: React.ReactNode[] = [];
  for (const rep of [0, 1]) {
    for (let i = 0; i < 48; i++) {
      const o = i ? half[i - 1] : half[47];
      const c = half[i];
      const x = (rep * w) / 2 + i * step + step / 2;
      const top = Y(Math.max(o, c));
      const bot = Y(Math.min(o, c));
      const up = c >= o;
      out.push(
        <line key={`l${rep}-${i}`} x1={f(x)} x2={f(x)} y1={f(Y(Math.max(o, c) + 0.6))} y2={f(Y(Math.min(o, c) - 0.6))} stroke="var(--bgink)" strokeWidth="1" vectorEffect="non-scaling-stroke" />,
        up ? (
          <rect key={`r${rep}-${i}`} x={f(x - step * 0.3)} y={f(top)} width={f(step * 0.6)} height={f(Math.max(bot - top, 2))} rx="2" fill="none" stroke="var(--bgink)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
        ) : (
          <rect key={`r${rep}-${i}`} x={f(x - step * 0.3)} y={f(top)} width={f(step * 0.6)} height={f(Math.max(bot - top, 2))} rx="2" fill="var(--bgink)" />
        ),
      );
    }
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      {out}
    </svg>
  );
}

export function MarketBackground() {
  return (
    <div className="tw-bg" aria-hidden="true">
      <div className="gridp" />
      <div className="tw-bgb b1" style={{ top: "9%", height: 260, animationDuration: "120s" }}>
        <BandCandles seed={3} />
      </div>
      <div className="tw-bgb b2" style={{ top: "34%", height: 300, animationDuration: "160s" }}>
        <BandLine seed={7} color="--bgline2" />
      </div>
      <div className="tw-bgb b3" style={{ top: "64%", height: 240, animationDuration: "140s" }}>
        <BandCandles seed={11} />
      </div>
      <div className="tw-bgb b4" style={{ top: "86%", height: 220, animationDuration: "180s" }}>
        <BandLine seed={19} color="--bgink" />
      </div>
    </div>
  );
}
