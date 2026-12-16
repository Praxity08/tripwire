// Design QA gallery: every shared visual filled with the design brief's SAMPLE data, so the filled states can be
// compared with the Claude Design mockups while the real database is still empty.
// Development only: returns 404 in production, is not linked anywhere, and is marked noindex.

import { notFound } from "next/navigation";
import ReturnChart, { type Point } from "@/components/ReturnChart";
import {
  Banner,
  BROKER_DOWN,
  Card,
  Delta,
  Empty,
  HoldingTimer,
  Kpis,
  Meter,
  MoneyBig,
  PageHeader,
  Row,
  Stat,
  StatusIcon,
  StopTargetRange,
} from "@/components/ui";
import {
  DivergingBars,
  Funnel,
  HBarList,
  MiniColumns,
  PilotWeek,
  RealisedWaterfall,
  ReturnsKey,
  RuleWeek,
  ScheduleStrip,
  ScoreStrip,
  SignalStrip,
  Sparkline,
  TradeProgress20,
  TrustShift,
  VsBars,
  WeekTimeline,
  WinLossDonut,
} from "@/components/viz";

export const dynamic = "force-dynamic";
export const metadata = { title: "Design QA (sample data)", robots: { index: false, follow: false } };

// ---------------------------------------------------------------- sample series (deterministic)
function walk(n: number, start: number, end: number, vol: number, seed: number) {
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647 - 0.5;
  };
  const xs = [0];
  for (let i = 1; i < n; i++) xs.push(xs[i - 1] + rnd() * vol * 2.4);
  return xs.map((x, i) => start + x - (xs[n - 1] * i) / (n - 1) + ((end - start) * i) / (n - 1));
}
const MON_P = walk(27, 0, 0.21, 0.035, 11);
const MON_S = walk(27, 0, 0.09, 0.03, 23);
const TUE_P = walk(8, 0.24, 0.42, 0.035, 37);
const TUE_S = walk(8, 0.11, 0.18, 0.03, 41);
const at = (day: string, i: number) => new Date(new Date(`${day}T14:30:00Z`).getTime() + i * 15 * 60_000).toISOString();
const SERIES: Point[] = [
  ...MON_P.map((p, i) => ({ t: at("2026-12-14", i), portfolio: p, spy: MON_S[i] })),
  ...TUE_P.map((p, i) => ({ t: at("2026-12-15", i), portfolio: p, spy: TUE_S[i] })),
];

const DAYS = ["Mon 14 Dec", "Tue 15 Dec", "Wed 16 Dec", "Thu 17 Dec", "Fri 18 Dec"];
const NOW = 1 + 1.75 / 6.5; // Tue session, 21:45 IST
const WEEK_ROWS = [
  { ticker: "ACMR", sub: "open", bars: [{ kind: "held" as const, a: 0, b: NOW, text: "day 2 of 3" }, { kind: "left" as const, a: NOW, b: 3, text: "sell by Wed" }] },
  { ticker: "DRI", sub: "open", bars: [{ kind: "held" as const, a: 1, b: NOW, text: "" }, { kind: "left" as const, a: NOW, b: 4, text: "sell by Thu" }] },
  { ticker: "NVAX", sub: "open", bars: [{ kind: "held" as const, a: 1, b: NOW, text: "" }, { kind: "left" as const, a: NOW, b: 4, text: "sell by Thu" }] },
  { ticker: "WGO", sub: "sold", bars: [{ kind: "done" as const, a: 0, b: 1, text: "▲3.9% · take-profit" }] },
  { ticker: "LMT", sub: "sold", bars: [{ kind: "done" as const, a: 0, b: 0.62, text: "▼2.1% · stop" }] },
];
const RETURNS = [
  { label: "WGO", value: 3.9 },
  { label: "ACMR", value: 2.13, open: true },
  { label: "NVAX", value: 1.0, open: true },
  { label: "DRI", value: -0.56, open: true },
  { label: "LMT", value: -2.1 },
];
const FACTORS = [
  { name: "Impact", value: 0.7 },
  { name: "Surprise", value: 0.83 },
  { name: "Confidence", value: 0.9 },
  { name: "Source trust", value: 1.2 },
  { name: "Freshness", value: 0.95 },
  { name: "Room to move", value: 0.88 },
  { name: "Market confirmation", value: 1.1 },
  { name: "Market regime", value: 0.97 },
];

export default function DesignQA() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <>
      <PageHeader
        kicker="Development only · not linked"
        title="Design QA — sample data, not live"
        sub="Every shared visual filled with the design brief's sample numbers, to compare with the Claude Design mockups. None of these figures are real; this page returns 404 in production."
      />
      <Banner kind="unk">
        <b>Sample data.</b> Illustrative values from DESIGN_BRIEF.md §8 and the mockup generator. Nothing on this page comes from the trading system.
      </Banner>

      <Kpis>
        <Stat label="Portfolio value" value={<MoneyBig v={100420.15} />} visual={<Sparkline series={SERIES.map((p) => p.portfolio)} label="Portfolio, % since start" />} note={<>Since start <Delta v={0.42} /></>} />
        <Stat label="S&P 500 since start" value={<Delta v={0.18} />} visual={<Sparkline series={SERIES.map((p) => p.spy ?? 0)} color="--s2" label="S&P 500, % since start" />} note="Tripwire ahead by +0.24 pts" />
        <Stat label="Completed trades" value={<>7<small> / 20</small></>} visual={<TradeProgress20 wins={4} losses={3} open={3} legend={false} />} note="4 winners · 3 open" />
        <Stat label="Cash" value="41.0%" visual={<Meter value={41} max={100} marker={5} markerLabel="floor 5%" label="Cash 41% of portfolio, floor 5%" />} note="$41,200" />
        <Stat
          label="AI running cost"
          value="$0.94"
          visual={<MiniColumns items={[{ label: "Mon", value: 0.412 }, { label: "Tue", value: 0.31 }]} label="Cost per day: Mon $0.41, Tue $0.31" />}
          note="$0.31 in the last 24 h"
        />
      </Kpis>

      <Row layout="2-1">
        <Card title="ReturnChart" subtitle="Portfolio vs S&P 500, % since start (hover for the crosshair)">
          <ReturnChart data={SERIES} />
        </Card>
        <Card title="Funnel" subtitle="Last 24 hours">
          <Funnel
            steps={[
              { label: "News collected", value: 412 },
              { label: "Read by the AI", value: 96 },
              { label: "Signals scored", value: 31 },
              { label: "Above threshold", value: 6 },
              { label: "Bought", value: 3 },
            ]}
          />
        </Card>
      </Row>

      <Row layout="2-1">
        <Card title="WeekTimeline" subtitle="This week, day by day">
          <WeekTimeline days={DAYS} todayIndex={1} now={NOW} nowLabel="now 21:45" rows={WEEK_ROWS} />
        </Card>
        <Card title="WinLossDonut + RealisedWaterfall" subtitle="Results so far">
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
            <WinLossDonut wins={4} losses={3} />
          </div>
          <RealisedWaterfall trades={[{ label: "WGO", pnl: 241.1 }, { label: "LMT", pnl: -148.2 }, { label: "ACMR", pnl: 120.5 }, { label: "TGT", pnl: 60 }, { label: "KMX", pnl: 39 }]} topN={2} />
        </Card>
      </Row>

      <Row layout="1-1">
        <Card title="DivergingBars" subtitle="Return by trade">
          <DivergingBars rows={RETURNS} />
          <ReturnsKey />
        </Card>
        <Card title="SignalStrip" subtitle="Every signal vs the threshold">
          <SignalStrip
            threshold={0.12}
            signals={[
              { ticker: "CCL", score: 0.29, bought: false },
              { ticker: "AVO", score: 0.38, bought: false },
              { ticker: "LMT", score: 0.41, bought: true },
              { ticker: "WGO", score: 0.47, bought: true },
              { ticker: "ACMR", score: 0.51, bought: true },
            ]}
            note="AVO cleared the score but failed the volume rule"
          />
        </Card>
      </Row>

      <Row layout="1-1">
        <Card title="ScoreStrip + gauge" subtitle="ACMR trade detail">
          <ScoreStrip factors={FACTORS} bonus={0.1} bonusNote="8-K and press release agree" score={0.51} threshold={0.12} />
        </Card>
        <Card title="ScheduleStrip" subtitle="Tonight's schedule (IST)">
          <ScheduleStrip
            now={21.75}
            lanes={[
              { name: "Daily report", runs: [{ at: 19, done: true }] },
              { name: "Premarket scan", runs: [{ at: 18, done: true }] },
              { name: "Open entries", runs: [{ at: 20.25, done: true }] },
              { name: "Intraday cycle", ticks: { from: 20.5, to: 26.25, every: 0.25 } },
              { name: "Daily review", runs: [{ at: 27.25, done: false }] },
            ]}
          />
        </Card>
      </Row>

      <Row layout="3">
        <Card title="VsBars + PilotWeek">
          <VsBars a={0.42} b={0.18} big />
          <div style={{ marginTop: 18 }}>
            <PilotWeek days={["Mon", "Tue", "Wed", "Thu", "Fri"]} todayIndex={1} progress={0.27} />
          </div>
          <div style={{ marginTop: 18 }}>
            <TradeProgress20 wins={4} losses={3} open={3} />
          </div>
        </Card>
        <Card title="HBarList" subtitle="Your money, piece by piece (1/14 share)">
          <HBarList
            label="Family share by holding"
            rows={[
              { label: "Cash", value: 2942.89, color: "--ink-3" },
              { label: "DRI", value: 614.86 },
              { label: "ACMR", value: 468.0 },
              { label: "NVAX", value: 370.29 },
            ]}
          />
        </Card>
        <Card title="TrustShift + RuleWeek">
          <div className="tw-cs" style={{ margin: "0 0 4px" }}>
            Source trust: Company press release 1.00 → 0.95
          </div>
          <TrustShift from={1} to={0.95} />
          <div style={{ marginTop: 18 }}>
            <RuleWeek
              days={["Mon", "Tue", "Wed", "Thu", "Fri"]}
              versions={[
                { v: "v1", pos: 0, when: "Mon 18:00", current: false },
                { v: "v2", pos: 0.98, when: "Tue 10:12", current: true },
              ]}
            />
          </div>
        </Card>
      </Row>

      <Row layout="3">
        <Card title="HoldingTimer + StopTargetRange">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <HoldingTimer day={2} /> <span className="tw-cs" style={{ margin: 0 }}>Day 2 of 3 · sell by Wed</span>
            </div>
            <StopTargetRange stop={29.33} target={32.69} entry={30.55} now={31.2} />
            <Meter value={8.7} max={10} marker={9} markerLabel="buy cap 9%" label="Largest holding 8.7% of a 10% limit" />
          </div>
        </Card>
        <Card title="Status icons">
          <div className="tw-list">
            <div className="tw-li">
              <StatusIcon kind="ok" />
              <div style={{ flex: 1 }}>
                <b>System running</b>
                <div className="tw-cs" style={{ margin: 0 }}>Last activity Tue 15 Dec, 21:45</div>
              </div>
              <span className="tw-lbl up">Passed</span>
            </div>
            <div className="tw-li">
              <StatusIcon kind="fail" />
              <div style={{ flex: 1 }}>
                <b>Largest holding 10.4%</b>
                <div className="tw-cs" style={{ margin: 0 }}>Limit 10% · example of a failed check</div>
              </div>
              <span className="tw-lbl down">Failed</span>
            </div>
            <div className="tw-li">
              <StatusIcon kind="unk" />
              <div style={{ flex: 1 }}>
                <b>Cash</b>
                <div className="tw-cs" style={{ margin: 0 }}>Waiting for the broker</div>
              </div>
              <span className="tw-lbl" style={{ color: "var(--warn)" }}>Waiting</span>
            </div>
          </div>
        </Card>
        <Card title="Empty state" id="trades">
          <Empty title="No trades yet" icon="news">
            The system buys only when a specific news event clears the score threshold and every risk rule.
          </Empty>
        </Card>
      </Row>

      <Banner kind="unk">{BROKER_DOWN}</Banner>
    </>
  );
}
