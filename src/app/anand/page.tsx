import { StatusChecks, checksChip, type Check } from "@/components/anand/StatusChecks";
import ReturnChart from "@/components/ReturnChart";
import {
  Banner,
  BROKER_DOWN,
  Card,
  Chip,
  Delta,
  Empty,
  Ext,
  HoldingTimer,
  Kpis,
  Meter,
  money,
  PageHeader,
  Pane,
  Row,
  SignedMoney,
  Stat,
} from "@/components/ui";
import { Cells, DivergingBars, MiniColumns, PilotWeek, RealisedWaterfall, TradeProgress20, TrustShift, VsBars } from "@/components/viz";
import { EVENT_LABELS, type EventType } from "@/lib/config";
import { costs, health, learningState, overview, returnSeries, rulesAndInbox, tradeLog } from "@/lib/dashboard";
import { dayInfo, holdingDay } from "@/lib/market";
import { fmtDay, fmtIST } from "@/lib/time";
import { EXIT_LABELS, pilotWeek } from "@/lib/week";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chairman summary" };

const ev = (e: string) => EVENT_LABELS[e as EventType] ?? e;
const noIST = (d: Date | string | null | undefined) => fmtIST(d).replace(" IST", "");
const finite = (v: unknown) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

type Trade = Awaited<ReturnType<typeof tradeLog>>[number];

function TradeCard({ t, label }: { t: Trade; label: string }) {
  const r = Number(t.return_pct);
  const up = r >= 0;
  return (
    <Card title={label}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <span className="tw-tk" style={{ fontSize: 20 }}>
            {t.ticker}
          </span>
          <div className="tw-mute" style={{ fontSize: 12.5 }}>
            {ev(t.event_type)}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className={`n ${up ? "up" : "down"}`} style={{ fontSize: 26, fontWeight: 600 }}>
            {up ? "▲" : "▼"}
            {Math.abs(r).toFixed(1)}%
          </div>
          <div style={{ fontWeight: 600 }}>
            <SignedMoney v={Number(t.pnl)} />
          </div>
        </div>
      </div>
      <p className="tw-cs" style={{ margin: "10px 0 0" }}>
        {t.reason}
      </p>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--grid)", flexWrap: "wrap" }}>
        <Chip>
          {EXIT_LABELS[t.exit_reason] ?? t.exit_reason ?? "Sold"} · {fmtDay(t.entry_day)} → {t.exit_at ? fmtDay(new Date(t.exit_at)) : "—"}
        </Chip>
        <Ext href={t.url}>Read the news</Ext>
      </div>
      <div style={{ marginTop: 14 }}>
        <DivergingBars rows={[{ label: t.ticker, value: r }]} max={Math.max(5, Math.abs(r))} />
      </div>
    </Card>
  );
}

export default async function AnandPage() {
  const [o, trades, learn, ri, h, series, c, w] = await Promise.all([
    overview(),
    tradeLog(),
    learningState(),
    rulesAndInbox(),
    health(),
    returnSeries(),
    costs(),
    pilotWeek(),
  ]);
  const day = await dayInfo().catch(() => null);
  const rules = o.rules;
  const closed = trades.filter((t) => t.status === "closed");
  const open = trades.filter((t) => t.status === "open");
  const wins = closed.filter((t) => Number(t.pnl) > 0).length;
  const losses = closed.length - wins;
  const byReturn = [...closed].sort((a, b) => Number(b.return_pct) - Number(a.return_pct));
  const best = byReturn[0];
  const worst = byReturn.length > 1 ? byReturn[byReturn.length - 1] : undefined;
  const winRate = closed.length ? (wins / closed.length) * 100 : null;
  const brokerDown = o.equity === null;

  // Rule compliance, checked live.
  const largestPos = o.equity ? [...o.positions].sort((a, b) => Number(b.market_value) - Number(a.market_value))[0] : undefined;
  const largest = o.equity ? (largestPos ? (Number(largestPos.market_value) / o.equity) * 100 : 0) : null;
  const cashPct = o.equity && o.cash !== null ? (o.cash / o.equity) * 100 : null;
  const holdDays = day ? open.map((t) => ({ t, d: holdingDay(t.entry_day, day.today, day.all) })) : [];
  const overdue = holdDays.filter((x) => x.d > rules.max_hold_days);
  const oldest = [...holdDays].sort((a, b) => b.d - a.d)[0];
  const linked = trades.filter((t) => t.url && t.reason).length;
  const allLinked = linked === trades.length;
  const running = h.lastRunAgeHours === null ? null : h.lastRunAgeHours < 26;
  const jobsOk = h.jobs.filter((j) => j.status !== "error").length;
  const lastChange = learn.changes[0];
  const lastRule = ri.versions.find((v) => v.source_email_id);
  const diff = o.returnPct !== null && o.spyReturnPct !== null ? o.returnPct - o.spyReturnPct : null;

  const n = w.days.length;
  const pilotNotStarted = w.now === null && w.todayIndex === 0 && w.progress === 0;
  const pilotDone = w.now === null && w.todayIndex === n - 1 && w.progress >= 1;
  const weekLabel = pilotNotStarted ? `Starts ${w.days[0]}` : pilotDone ? "Complete" : `Day ${w.todayIndex + 1} of ${n}`;

  const checks: Check[] = [
    {
      ok: running,
      title: running === null ? "System has not run yet" : running ? "System running" : "No activity in the last day",
      detail: h.lastRun ? `Last activity ${noIST(h.lastRun)}` : "Waiting for the first scheduled job",
      visual: h.jobs.length ? <Cells total={h.jobs.length} filled={jobsOk} w={14} label={`${jobsOk} of ${h.jobs.length} jobs ran without an error`} /> : undefined,
    },
    {
      ok: largest === null ? null : largest <= rules.max_position_pct,
      title: largest === null ? "Largest holding" : `Largest holding ${largest.toFixed(1)}%`,
      detail: largest === null ? "Waiting for the broker" : `Limit ${rules.max_position_pct}%${largestPos ? ` · ${largestPos.symbol}` : " · nothing held"}`,
      visual: largest === null ? undefined : <Meter value={Math.min(largest, rules.max_position_pct)} max={rules.max_position_pct} marker={rules.max_position_pct} label={`${largest.toFixed(1)}% of a ${rules.max_position_pct}% limit`} />,
    },
    {
      ok: o.cash === null ? null : o.cash > 0,
      title: o.cash === null ? "Cash" : `Cash ${money(o.cash, 0)}`,
      detail: o.cash === null ? "Waiting for the broker" : "Never below zero",
      visual: cashPct === null ? undefined : <Meter value={cashPct} max={100} marker={rules.cash_buffer_pct} label={`Cash ${cashPct.toFixed(0)}% of the portfolio, floor ${rules.cash_buffer_pct}%`} />,
    },
    {
      ok: day ? overdue.length === 0 : null,
      title: overdue.length ? `${overdue.length} holding(s) past the ${rules.max_hold_days}-day limit` : `All holdings within ${rules.max_hold_days} trading days`,
      detail: !day ? "Trading calendar unavailable" : oldest ? `Oldest: ${oldest.t.ticker}, day ${oldest.d} of ${rules.max_hold_days}` : "Nothing held right now",
      visual: oldest ? <HoldingTimer day={Math.min(oldest.d, rules.max_hold_days)} max={rules.max_hold_days} /> : undefined,
    },
    {
      ok: trades.length ? allLinked : true,
      title: allLinked ? "Every trade has a written reason and news link" : "A trade is missing its reason or link",
      detail: trades.length ? `${linked} of ${trades.length} trades` : "No trades yet; checked on every new trade",
      visual: trades.length ? <Cells total={Math.min(trades.length, 20)} filled={Math.min(linked, 20)} label={`${linked} of ${trades.length} trades have a reason and link`} /> : undefined,
    },
  ];
  const passing = checks.filter((x) => x.ok === true).length;

  const costDays = [...c.byDay].reverse().slice(-5);
  const pnlCols = closed.slice(0, 6).map((t) => ({ label: t.ticker, value: Number(t.pnl), color: Number(t.pnl) >= 0 ? "--good" : "--crit" }));
  const trustChange = lastChange && /trust/i.test(lastChange.parameter) && finite(lastChange.old_value) && finite(lastChange.new_value);

  return (
    <>
      <PageHeader kicker="Dashboards · Chairman" title="Chairman summary" sub="The pilot in one page." />

      {brokerDown && <Banner kind="unk">{BROKER_DOWN}</Banner>}

      <section className="tw-card ch-stand theme-fade" style={{ padding: "28px 30px", borderRadius: "var(--r-xl)" }}>
        <div className="tw-g c-3-2" style={{ gap: 32, alignItems: "center" }}>
          <div>
            <p className="tw-ov" style={{ color: "var(--brand)" }}>
              Where we stand · {noIST(new Date())}
            </p>
            <p className="ch-sent" style={{ fontFamily: "var(--disp)", fontSize: 30, lineHeight: 1.25, letterSpacing: "-.02em", margin: "12px 0 0", textWrap: "pretty" }}>
              {brokerDown ? (
                <>Live portfolio figures are unavailable right now. </>
              ) : (
                <>
                  The portfolio is worth <b className="n">{money(o.equity, 0)}</b>, <Delta v={o.returnPct} dp={2} /> since the start
                  {o.spyReturnPct !== null && (
                    <>
                      , against <span className="n">{`${o.spyReturnPct >= 0 ? "▲" : "▼"}${Math.abs(o.spyReturnPct).toFixed(2)}%`}</span> for the S&amp;P 500
                    </>
                  )}
                  .{" "}
                </>
              )}
              <span className="tw-mute">
                {o.closed} of at least {rules.min_trades_target} required trades {o.closed === 1 ? "is" : "are"} complete{o.open ? `, with ${o.open} open` : ""}.
              </span>
            </p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <VsBars a={brokerDown ? null : o.returnPct} b={o.spyReturnPct} an="Tripwire" bn="S&P 500" big />
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                <span className="tw-mute">Pilot week</span>
                <b>{weekLabel}</b>
              </div>
              <PilotWeek days={w.shortDays} todayIndex={pilotNotStarted ? -1 : w.todayIndex} progress={w.progress} />
            </div>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                <span className="tw-mute">Required trades</span>
                <b className="n">
                  {o.closed} of {rules.min_trades_target}
                </b>
              </div>
              <TradeProgress20 wins={wins} losses={losses} open={o.open} target={rules.min_trades_target} />
            </div>
          </div>
        </div>
      </section>

      <Kpis cols={4}>
        <Stat
          label="Return vs S&P 500"
          value={
            diff === null ? (
              <span className="tw-faint">—</span>
            ) : (
              <>
                <span className={diff >= 0 ? "up" : "down"}>
                  {diff >= 0 ? "+" : "−"}
                  {Math.abs(diff).toFixed(2)}
                </span>
                <small> pts</small>
              </>
            )
          }
          visual={diff === null ? undefined : <VsBars a={o.returnPct} b={o.spyReturnPct} />}
          note={diff === null ? "Waiting for live figures" : diff >= 0 ? "Tripwire ahead of the market" : "Tripwire behind the market"}
        />
        <Stat
          label="Winning trades"
          value={
            winRate === null ? (
              <span className="tw-faint">—</span>
            ) : (
              <>
                {winRate.toFixed(0)}
                <small>%</small>
              </>
            )
          }
          visual={
            closed.length ? (
              <div style={{ display: "flex", gap: 3 }} role="img" aria-label={`${wins} won, ${losses} lost`}>
                {[...Array(wins).fill("--good"), ...Array(losses).fill("--crit")].slice(0, 20).map((col, i) => (
                  <i key={i} style={{ flex: 1, height: 12, borderRadius: 3, background: `var(${col})` }} />
                ))}
              </div>
            ) : undefined
          }
          note={closed.length ? `${wins} of ${closed.length} completed trades` : "No completed trades yet"}
        />
        <Stat
          label="Realised P&L"
          value={closed.length ? <SignedMoney v={o.realised} /> : <span className="tw-faint">$0.00</span>}
          visual={pnlCols.length ? <MiniColumns items={pnlCols} label={`Realised by trade: ${pnlCols.map((p) => `${p.label} ${p.value.toFixed(2)}`).join(", ")}`} /> : undefined}
          note="Across completed trades"
        />
        <Stat
          label="Running cost to date"
          value={money(o.aiCostTotal)}
          visual={
            costDays.length ? (
              <MiniColumns items={costDays.map((d) => ({ label: fmtDay(d.day).split(" ")[0], value: Number(d.cost) }))} label={`Cost per day: ${costDays.map((d) => `${fmtDay(d.day)} ${money(Number(d.cost), 3)}`).join(", ")}`} />
            ) : undefined
          }
          note="AI analyst; hosting and data are free tiers"
        />
      </Kpis>

      <Row layout="1-1">
        <Card title="Portfolio vs S&P 500" subtitle="% return since the start">
          <ReturnChart data={series} portfolioLabel="Portfolio" />
        </Card>
        <Card title="How the realised profit adds up" subtitle="Completed trades, in order of size of effect">
          {closed.length ? (
            <RealisedWaterfall trades={closed.map((t) => ({ label: t.ticker, pnl: Number(t.pnl) }))} />
          ) : (
            <Empty title="No completed trades yet" icon="cash">
              Each completed trade adds or subtracts a bar here, building up to the realised total.
            </Empty>
          )}
        </Card>
      </Row>

      <Row layout="1-1">
        {best ? (
          <TradeCard t={best} label="Best trade" />
        ) : (
          <Card title="Best trade">
            <Empty title="No completed trades yet">The best and worst trades appear once positions are sold, within 3 trading days of buying.</Empty>
          </Card>
        )}
        {worst ? (
          <TradeCard t={worst} label="Worst trade" />
        ) : (
          <Card title="Worst trade">
            <Empty title={best ? "Only one completed trade so far" : "No completed trades yet"}>The worst trade is shown once there are at least two completed trades.</Empty>
          </Card>
        )}
      </Row>

      <Row layout="3-2">
        <Card title="Status checks" subtitle={`${passing} of ${checks.length} passing`} right={checksChip(checks)}>
          <StatusChecks checks={checks} />
        </Card>
        <Card title="Learning and instructions">
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Pane>
              <p className="tw-ov">Latest learning change</p>
              {lastChange ? (
                <>
                  <b style={{ display: "block", marginTop: 6 }}>{lastChange.parameter}</b>
                  <div className="n" style={{ fontSize: 20, fontWeight: 600, margin: "4px 0" }}>
                    {lastChange.old_value} → {lastChange.new_value}
                  </div>
                  {trustChange && <TrustShift from={Number(lastChange.old_value)} to={Number(lastChange.new_value)} />}
                  <span className="tw-cs" style={{ margin: 0 }}>
                    {lastChange.reason}
                    {lastChange.reverted_at ? " (later undone)" : ""}
                  </span>
                </>
              ) : (
                <p className="tw-cs" style={{ margin: "6px 0 0" }}>
                  No adjustments yet. The system reviews every closed trade after the US close.
                </p>
              )}
            </Pane>
            <Pane>
              <p className="tw-ov">Latest instruction from the investment head</p>
              {lastRule ? (
                <>
                  <b style={{ display: "block", marginTop: 6 }}>“{lastRule.summary}”</b>
                  <span className="tw-cs" style={{ margin: 0 }}>
                    Verified email · {noIST(lastRule.effective_at)} · applied as rule v{lastRule.id}
                  </span>
                </>
              ) : (
                <p className="tw-cs" style={{ margin: "6px 0 0" }}>
                  None received; the original pilot rules apply.
                </p>
              )}
            </Pane>
          </div>
        </Card>
      </Row>
    </>
  );
}
