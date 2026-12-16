// Investment head view (Karthik): every trade, the news behind it, how it was scored, the rules, learning,
// inbox, running cost and system health. Layout: tripwire-handoff HANDOFF.md §7.1 / InvestmentHead.html.

import Link from "next/link";
import ReturnChart from "@/components/ReturnChart";
import { Icon } from "@/components/icons";
import { MiniDiverge, noIst, RuleTile, scheduleLanes, TrustRow } from "@/components/karthik/parts";
import { TradeRow } from "@/components/karthik/TradeRow";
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
  MoneyBig,
  num,
  PageHeader,
  Pane,
  Row,
  SignedMoney,
  Stat,
  StatusIcon,
  StopTargetRange,
  Tag,
  type StatusKind,
} from "@/components/ui";
import {
  DivergingBars,
  Funnel,
  HBarList,
  MiniColumns,
  RealisedWaterfall,
  ReturnsKey,
  RuleWeek,
  ScheduleStrip,
  SignalStrip,
  Sparkline,
  TradeProgress20,
  TrustShift,
  WeekTimeline,
  WinLossDonut,
} from "@/components/viz";
import { EVENT_LABELS, SOURCE_LABELS, type EventType, type SourceKind } from "@/lib/config";
import { costs, funnel, health, learningState, overview, rejectedSignals, returnSeries, rulesAndInbox, tradeLog } from "@/lib/dashboard";
import { MISTAKE_LABELS, type MistakeType } from "@/lib/learning-rules";
import { fmtDay, fmtIST } from "@/lib/time";
import { EXIT_LABELS, pilotWeek, weekRows } from "@/lib/week";
import { InstructionForm } from "@/components/InstructionForm";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Investment head" };

const ev = (e: string) => EVENT_LABELS[e as EventType] ?? e;
const src = (s: string) => SOURCE_LABELS[s as SourceKind] ?? s;
const n = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const weekdayOf = (day: string) => fmtDay(day).split(" ")[0];
const TRADES_SHOWN = 10;

export default async function KarthikPage() {
  const [o, series, trades, rejected, f, learn, ri, c, h, w] = await Promise.all([
    overview(),
    returnSeries(),
    tradeLog(),
    rejectedSignals(40),
    funnel(),
    learningState(),
    rulesAndInbox(),
    costs(),
    health(),
    pilotWeek(),
  ]);
  const rules = o.rules;
  const maxHold = rules.max_hold_days;
  const brokerDown = o.equity === null;
  const threshold = learn.tuning.threshold.value;
  const closed = trades.filter((t) => t.status === "closed");
  const openTrades = trades.filter((t) => t.status === "open" || t.status === "pending");
  const losses = Math.max(0, o.closed - o.wins);
  const cashPct = o.equity && o.cash !== null ? (o.cash / o.equity) * 100 : null;
  const diff = o.returnPct !== null && o.spyReturnPct !== null ? o.returnPct - o.spyReturnPct : null;
  const tradeFor = (sym: string) => openTrades.find((t) => t.ticker === sym);
  const posFor = (sym: string) => o.positions.find((p) => p.symbol === sym);
  const posPct = (p: { market_value: string }) => (o.equity ? (Number(p.market_value) / o.equity) * 100 : null);
  const investedPct = o.equity ? o.positions.reduce((s, p) => s + Number(p.market_value), 0) / o.equity * 100 : null;

  // ---- health
  const jobErrors = h.jobs.filter((j) => j.status === "error");
  const healthKind: StatusKind = h.jobs.length === 0 ? "unk" : jobErrors.length ? "fail" : "ok";
  const healthText =
    h.jobs.length === 0
      ? "Waiting for the first run"
      : jobErrors.length
        ? `${jobErrors.length} job${jobErrors.length > 1 ? "s" : ""} failed on the last run`
        : "All jobs ran successfully";
  const { lanes, nowH } = scheduleLanes(h.jobs as { job: string; started_at: string | null }[]);

  // ---- signals vs threshold (this week's scored signals: bought trades + the ones not bought)
  const strip = [
    ...trades.filter((t) => n(t.score)).map((t) => ({ ticker: t.ticker as string, score: Number(t.score), bought: true })),
    ...rejected.filter((s) => n(s.score) && Number(s.score) > 0).map((s) => ({ ticker: s.ticker as string, score: Number(s.score), bought: false })),
  ].slice(0, 14);
  const ruleBlocked = rejected.filter((s) => n(s.score) !== null && Number(s.score) >= Number(s.threshold ?? threshold) && s.status === "rejected");

  // ---- return by trade
  const returnRows = [
    ...closed.slice(0, 6).map((t) => ({ label: t.ticker as string, value: Number(t.return_pct), open: false })),
    ...o.positions.map((p) => ({ label: p.symbol, value: Number(p.unrealized_plpc) * 100, open: true })),
  ].filter((r) => Number.isFinite(r.value));
  const returnMax = Math.max(1, ...returnRows.map((r) => Math.abs(r.value)));

  // ---- rules tiles data
  const largest = o.positions.length ? o.positions.map((p) => ({ s: p.symbol, pct: posPct(p) ?? 0 })).sort((a, b) => b.pct - a.pct)[0] : null;
  const oldest = [...openTrades].sort((a, b) => String(a.entry_day).localeCompare(String(b.entry_day)))[0];
  const oldestHold = oldest ? w.holding(oldest.entry_day, maxHold) : null;
  const latestBuy = trades.find((t) => n(t.score) !== null);
  const latestOpen = openTrades.find((t) => n(t.stop_price) && n(t.target_price));
  const latestOpenPos = latestOpen ? posFor(latestOpen.ticker) : undefined;
  const stopPct = learn.tuning.stop_loss_pct.value;
  const tpPct = learn.tuning.take_profit_pct.value;
  const current = ri.versions[0];

  // ---- costs
  const days = [...c.byDay].reverse().slice(-7);
  const maxDayCost = Math.max(...days.map((d) => Number(d.cost)), 0);
  const realised = closed.reduce((s, t) => s + Number(t.pnl || 0), 0);
  const lastChange = learn.changes[0];
  const activeLesson = learn.lessons.find((l) => l.status === "active") ?? learn.lessons[0];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped SQL row from tradeLog()
  const row = (t: Record<string, any>, open = false) => {
    const live = t.status === "closed" ? undefined : posFor(t.ticker);
    return (
      <TradeRow
        key={t.id}
        t={t}
        open={open}
        openReturnPct={live ? Number(live.unrealized_plpc) * 100 : null}
        holdDay={t.status !== "closed" && t.entry_day ? w.holding(t.entry_day, maxHold).day : null}
        maxHold={maxHold}
        threshold={threshold}
      />
    );
  };

  const jumps: [string, string, string | number | null][] = [
    ["positions", "Positions", o.positions.length || openTrades.length],
    ["trades", "Trades", trades.length],
    ["rules", "Rules", current ? `v${current.id}` : null],
    ["instruct", "Change a rule", null],
    ["rejected", "Not bought", rejected.length],
    ["trust", "Source trust", null],
    ["learning", "Learning", null],
    ["rule-history", "Rule history", null],
    ["inbox", "Inbox", ri.emails.length],
    ["cost", "Cost", null],
    ["health", "Health", null],
  ];

  return (
    <>
      <PageHeader
        kicker="Dashboards · Investment head"
        title="Investment head view"
        sub="Every trade, the news behind it, how it was scored, and what the system costs to run. Times in IST."
        right={
          <a className="tw-pill" href="#health" style={{ height: 40, padding: "0 14px 0 9px", gap: 9 }}>
            <StatusIcon kind={healthKind} />
            <span>
              <b>{healthText}</b>
              {h.jobs.length > 0 && ` · ${h.jobs.length - jobErrors.length} of ${h.jobs.length}`}
            </span>
          </a>
        }
      />

      <nav className="tw-jump" aria-label="On this page">
        {jumps.map(([a, l, cnt]) => (
          <a key={a} className="tw-jl" href={`#${a}`}>
            {l}
            {cnt !== null && <em>{cnt}</em>}
          </a>
        ))}
      </nav>

      {brokerDown && <Banner kind="unk">{BROKER_DOWN}</Banner>}

      <Kpis>
        <Stat
          label="Portfolio value"
          value={<MoneyBig v={o.equity} />}
          visual={!brokerDown && <Sparkline series={series.map((p) => p.portfolio)} label="Portfolio, % since start" />}
          note={
            <>
              Since start <Delta v={o.returnPct} />
            </>
          }
        />
        <Stat
          label="S&P 500 since start"
          value={o.spyReturnPct === null ? <span className="tw-faint">—</span> : <span className="tw-d">{`${o.spyReturnPct >= 0 ? "▲" : "▼"} ${Math.abs(o.spyReturnPct).toFixed(2)}%`}</span>}
          visual={!brokerDown && <Sparkline series={series.filter((p) => p.spy !== null).map((p) => p.spy as number)} color="--s2" label="S&P 500, % since start" />}
          note={
            diff === null ? (
              "Benchmark: the 500 largest US companies"
            ) : (
              <>
                Tripwire {diff >= 0 ? "ahead" : "behind"} by <b className={`n ${diff >= 0 ? "up" : "down"}`}>{`${diff >= 0 ? "+" : "−"}${Math.abs(diff).toFixed(2)} pts`}</b>
              </>
            )
          }
        />
        <Stat
          label="Completed trades"
          value={
            <>
              {o.closed}
              <small> / {rules.min_trades_target}</small>
            </>
          }
          visual={<TradeProgress20 wins={o.wins} losses={losses} open={o.open} target={rules.min_trades_target} legend={false} />}
          note={`${o.wins} won · ${losses} lost · ${o.open} open`}
        />
        <Stat
          label="Cash"
          value={
            cashPct === null ? (
              <span className="tw-faint">—</span>
            ) : (
              <>
                {cashPct.toFixed(1)}
                <small>%</small>
              </>
            )
          }
          visual={cashPct !== null && <Meter value={cashPct} max={100} marker={rules.cash_buffer_pct} label={`Cash ${cashPct.toFixed(1)}% against a ${rules.cash_buffer_pct}% floor`} />}
          note={
            <>
              <span className="n">{money(o.cash)}</span> · floor {rules.cash_buffer_pct}%
            </>
          }
        />
        <Stat
          label="AI running cost"
          value={money(o.aiCostTotal)}
          visual={days.length > 0 && <MiniColumns items={days.map((d) => ({ label: weekdayOf(d.day), value: Number(d.cost) }))} label={`Cost per day: ${days.map((d) => `${fmtDay(d.day)} ${money(Number(d.cost), 3)}`).join(", ")}`} />}
          note={
            <>
              <span className="n">{money(o.aiCostDay)}</span> in the last 24 h
            </>
          }
        />
      </Kpis>

      <Row layout="2-1">
        <Card title="Portfolio vs S&P 500" subtitle="% return since start, every 15 minutes while the US market is open">
          <ReturnChart data={series} portfolioLabel="Portfolio" />
        </Card>
        <Card title="Funnel, last 24 h" subtitle="From headline to order">
          <Funnel
            steps={[
              { label: "News collected", value: f.news },
              { label: "Read by AI", value: f.read_by_ai },
              { label: "Signals scored", value: f.signals },
              { label: "Above threshold", value: f.above_threshold },
              { label: "Bought", value: f.bought },
            ]}
          />
          <p className="tw-cs" style={{ marginTop: 14 }}>
            Most news never becomes a trade, by design.
          </p>
        </Card>
      </Row>

      <Row layout="2-1">
        <Card title="This week, day by day" subtitle={`Every holding on the ${w.shortDays[0]}–${w.shortDays[w.shortDays.length - 1]} pilot calendar, with its ${maxHold}-day sell deadline`}>
          {trades.length ? (
            <WeekTimeline days={w.days} todayIndex={w.todayIndex} now={w.now} nowLabel={w.nowLabel} rows={weekRows(w, trades, maxHold)} />
          ) : (
            <Empty title="Nothing bought yet this week" icon="clock">
              Each holding appears here from the moment it is bought, with the time left before its {maxHold}-day sell deadline.
            </Empty>
          )}
        </Card>
        <Card title="Results so far" subtitle={`${o.closed} completed trade${o.closed === 1 ? "" : "s"}`}>
          {o.closed ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                <WinLossDonut wins={o.wins} losses={losses} size={128} />
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div>
                    <div className="tw-lbl">Realised P&amp;L</div>
                    <div className="n" style={{ fontSize: 24, fontWeight: 600 }}>
                      <SignedMoney v={o.realised} />
                    </div>
                  </div>
                  <div className="vz-key" style={{ flexDirection: "column", gap: 6 }}>
                    <span>
                      <i style={{ background: "var(--good)" }} />
                      {o.wins} winner{o.wins === 1 ? "" : "s"}
                    </span>
                    <span>
                      <i style={{ background: "var(--crit)" }} />
                      {losses} loser{losses === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 18 }}>
                <RealisedWaterfall trades={closed.map((t) => ({ label: t.ticker as string, pnl: Number(t.pnl) }))} />
              </div>
            </>
          ) : (
            <Empty title="No completed trades yet" icon="cash">
              Wins, losses and realised profit appear once the first position is sold.
            </Empty>
          )}
        </Card>
      </Row>

      <Card
        id="positions"
        title="Open positions"
        subtitle={
          o.positions.length
            ? `${o.positions.length} holding${o.positions.length === 1 ? "" : "s"}${investedPct !== null ? ` · ${investedPct.toFixed(1)}% of the portfolio invested` : ""}`
            : "Each is sold by its 3rd trading day, or earlier at the stop-loss / take-profit"
        }
      >
        {o.positions.length === 0 ? (
          <Empty title={brokerDown ? "Positions unavailable" : "Nothing held right now"} icon="clock">
            {brokerDown
              ? "The broker did not respond, so live holdings can't be shown. They return on the next 15-minute run."
              : `Open positions appear here with their ${maxHold}-day timer. Every position is sold by its ${maxHold === 3 ? "3rd" : `${maxHold}th`} trading day.`}
          </Empty>
        ) : (
          <>
            <div className="tw-scroll tw-hm">
              <table className="tw-t" style={{ minWidth: 980 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "14%" }}>Stock</th>
                    <th scope="col" className="r" style={{ width: "6%" }}>Shares</th>
                    <th scope="col" style={{ width: "12%" }}>Share of portfolio</th>
                    <th scope="col" className="r" style={{ width: "8%" }}>Bought at</th>
                    <th scope="col" className="r" style={{ width: "8%" }}>Now</th>
                    <th scope="col" className="r" style={{ width: "9%" }}>Return</th>
                    <th scope="col" style={{ width: "17%" }}>Stop / target</th>
                    <th scope="col" style={{ width: "17%" }}>Bought on</th>
                    <th scope="col" style={{ width: "9%" }}>News</th>
                  </tr>
                </thead>
                <tbody>
                  {o.positions.map((p) => {
                    const t = tradeFor(p.symbol);
                    const pct = posPct(p);
                    const hold = t ? w.holding(t.entry_day, maxHold) : null;
                    return (
                      <tr key={p.symbol}>
                        <th scope="row">
                          <div style={{ display: "flex", flexDirection: "column" }}>
                            <span className="tw-tk">{p.symbol}</span>
                            {t && <span className="tw-mute" style={{ fontSize: 12 }}>{ev(t.event_type)}</span>}
                          </div>
                        </th>
                        <td className="r">{Number(p.qty)}</td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span className="n" style={{ width: 38 }}>{pct === null ? "—" : `${pct.toFixed(1)}%`}</span>
                            <div className="tw-track" style={{ width: 56, height: 6 }} role="img" aria-label={`${pct?.toFixed(1)}% of a ${rules.max_position_pct}% limit`}>
                              <div className="tw-fill" style={{ width: `${Math.min(100, ((pct ?? 0) / rules.max_position_pct) * 100).toFixed(0)}%`, background: "var(--ink-2)" }} />
                            </div>
                          </div>
                        </td>
                        <td className="r">{money(Number(p.avg_entry_price))}</td>
                        <td className="r">{money(Number(p.current_price))}</td>
                        <td className="r">
                          <Delta v={Number(p.unrealized_plpc) * 100} />
                        </td>
                        <td>
                          {t && n(t.stop_price) && n(t.target_price) ? (
                            <StopTargetRange stop={Number(t.stop_price)} target={Number(t.target_price)} entry={n(t.entry_price) ?? Number(p.avg_entry_price)} now={Number(p.current_price)} width={140} />
                          ) : (
                            <span className="tw-faint">—</span>
                          )}
                        </td>
                        <td>
                          {t && hold ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                              <span>{fmtDay(t.entry_day)}</span>
                              <HoldingTimer day={hold.day} max={maxHold} />
                              <span className="tw-mute" style={{ fontSize: 11.5 }}>
                                Day {hold.day} of {maxHold}
                                {hold.sellBy ? ` · sell by ${hold.sellBy}` : ""}
                              </span>
                            </div>
                          ) : (
                            <span className="tw-faint">—</span>
                          )}
                        </td>
                        <td>{t ? <Ext href={t.url}>News</Ext> : <span className="tw-faint">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="tw-sm">
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {o.positions.map((p) => {
                  const t = tradeFor(p.symbol);
                  const pct = posPct(p);
                  const hold = t ? w.holding(t.entry_day, maxHold) : null;
                  return (
                    <Pane key={p.symbol} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div>
                          <span className="tw-tk" style={{ fontSize: 15 }}>{p.symbol}</span>
                          {t && <div className="tw-mute" style={{ fontSize: 12 }}>{ev(t.event_type)}</div>}
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <Delta v={Number(p.unrealized_plpc) * 100} />
                          <div className="tw-mute n" style={{ fontSize: 12 }}>
                            {money(Number(p.avg_entry_price))} → {money(Number(p.current_price))}
                          </div>
                        </div>
                      </div>
                      <div className="tw-mute" style={{ fontSize: 12.5 }}>
                        <b className="n" style={{ color: "var(--ink)" }}>{Number(p.qty)}</b> shares · <b className="n" style={{ color: "var(--ink)" }}>{pct === null ? "—" : `${pct.toFixed(1)}%`}</b> of portfolio
                        {t && ` · bought ${fmtDay(t.entry_day)}`}
                      </div>
                      {t && n(t.stop_price) && n(t.target_price) && (
                        <StopTargetRange stop={Number(t.stop_price)} target={Number(t.target_price)} entry={n(t.entry_price)} now={Number(p.current_price)} width={280} />
                      )}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                        {hold ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <span className="tw-lbl">
                              Day {hold.day} of {maxHold}
                              {hold.sellBy ? ` · sell by ${hold.sellBy}` : ""}
                            </span>
                            <HoldingTimer day={hold.day} max={maxHold} />
                          </div>
                        ) : (
                          <span />
                        )}
                        {t && <Ext href={t.url}>News</Ext>}
                      </div>
                    </Pane>
                  );
                })}
              </div>
            </div>
            <p className="tw-cs" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="clock" size={15} />
              Each is sold by its {maxHold === 3 ? "3rd" : `${maxHold}th`} trading day (buy day counts as day 1).
            </p>
          </>
        )}
      </Card>

      <Row layout="1-1">
        <Card title="Return by trade" subtitle="Since bought, open and sold">
          {returnRows.length ? (
            <>
              <DivergingBars rows={returnRows} max={returnMax} />
              <ReturnsKey />
            </>
          ) : (
            <Empty title="No trades to compare yet" icon="cap">
              Each trade&apos;s return since it was bought appears here, gains to the right and losses to the left.
            </Empty>
          )}
        </Card>
        <Card title="Every signal vs the threshold" subtitle="Scores this week; filled dots became trades">
          {strip.length ? (
            <SignalStrip
              signals={strip}
              threshold={threshold}
              note={ruleBlocked.length ? `${ruleBlocked.map((s) => s.ticker).slice(0, 3).join(", ")} cleared the score but failed a risk rule` : undefined}
            />
          ) : (
            <Empty title="No signals scored yet" icon="scoring">
              Every company-specific news item the AI reads gets a score. Those above {num(threshold)} go on to the risk checks.
            </Empty>
          )}
        </Card>
      </Row>

      <Card id="trades" title="Trade log" subtitle="Open a row for the reason, the news and how it was scored">
        {trades.length === 0 ? (
          <Empty title="No trades yet" icon="news">
            The system buys only when a specific news event clears the score threshold and every risk rule.
          </Empty>
        ) : (
          <>
            <div className="tw-tlh">
              <span>Stock</span>
              <span>Event</span>
              <span>Bought (IST)</span>
              <span>Score</span>
              <span>Result · exit</span>
              <span />
            </div>
            <div className="tw-tl">{trades.slice(0, TRADES_SHOWN).map((t, i) => row(t, i === 0))}</div>
            {trades.length > TRADES_SHOWN && (
              <details className="tw-dt animated" style={{ marginTop: 12 }}>
                <summary>
                  Show {trades.length - TRADES_SHOWN} more trades <Icon name="chev" size={14} sw={2} />
                </summary>
                <div className="tw-tl">{trades.slice(TRADES_SHOWN).map((t) => row(t))}</div>
              </details>
            )}
          </>
        )}
        <p className="tw-cs" style={{ margin: "12px 0 0" }}>
          Exit reasons: {Object.values(EXIT_LABELS).join(" · ")}
        </p>
      </Card>

      <Card
        id="rules"
        title="Rules in force"
        subtitle="Every buy must pass all of these"
        right={
          current ? (
            <Chip style={{ background: "var(--ink)", color: "var(--page)" }}>
              v{current.id} · since {noIst(fmtIST(current.effective_at))}
            </Chip>
          ) : (
            <Chip>Default pilot rules</Chip>
          )
        }
      >
        <div className="tw-g c-3 rules-g" style={{ gap: 10 }}>
          <RuleTile
            k="Max per stock"
            v={`${rules.max_position_pct}%`}
            note={`Buys up to ${rules.max_position_pct - rules.entry_buffer_pct}%`}
            visual={
              largest && (
                <>
                  <Meter value={largest.pct} max={rules.max_position_pct} marker={rules.max_position_pct - rules.entry_buffer_pct} markerLabel={`buy cap ${rules.max_position_pct - rules.entry_buffer_pct}%`} label={`Largest holding ${largest.pct.toFixed(1)}% of a ${rules.max_position_pct}% limit`} />
                  <span className="nt">
                    Largest now: {largest.s} {largest.pct.toFixed(1)}%
                  </span>
                </>
              )
            }
          />
          <RuleTile
            k="Cash kept aside"
            v={`${rules.cash_buffer_pct}%`}
            note="Never invested"
            visual={
              cashPct !== null && (
                <>
                  <Meter value={cashPct} max={100} marker={rules.cash_buffer_pct} markerLabel={`floor ${rules.cash_buffer_pct}%`} label={`Cash ${cashPct.toFixed(1)}% against a ${rules.cash_buffer_pct}% floor`} />
                  <span className="nt">Cash now: {cashPct.toFixed(1)}%</span>
                </>
              )
            }
          />
          <RuleTile
            k="Max hold"
            v={`${maxHold} trading days`}
            note="Buy day counts as day 1"
            visual={
              oldest &&
              oldestHold && (
                <>
                  <HoldingTimer day={oldestHold.day} max={maxHold} />
                  <span className="nt">
                    Oldest: {oldest.ticker}, day {oldestHold.day} of {maxHold}
                  </span>
                </>
              )
            }
          />
          <RuleTile
            k="Score threshold"
            v={threshold.toFixed(2)}
            note="Tuned nightly, in small steps"
            visual={
              latestBuy && (
                <>
                  <Meter value={Number(latestBuy.score)} max={1} marker={threshold} markerLabel={threshold.toFixed(2)} label={`Latest buy score ${Number(latestBuy.score).toFixed(2)} against ${threshold.toFixed(2)}`} />
                  <span className="nt">Latest buy: {Number(latestBuy.score).toFixed(2)}</span>
                </>
              )
            }
          />
          <RuleTile
            k="Stop-loss / take-profit"
            v={`−${num(stopPct)}% / +${num(tpPct)}%`}
            note="From the price paid"
            visual={
              latestOpen &&
              latestOpenPos && (
                <>
                  <div style={{ maxWidth: 220 }}>
                    <StopTargetRange stop={Number(latestOpen.stop_price)} target={Number(latestOpen.target_price)} entry={n(latestOpen.entry_price)} now={Number(latestOpenPos.current_price)} width={220} />
                  </div>
                  <span className="nt">
                    {latestOpen.ticker} now <Delta v={Number(latestOpenPos.unrealized_plpc) * 100} />
                  </span>
                </>
              )
            }
          />
          <RuleTile k="Daily loss kill-switch" v={`${rules.daily_loss_kill_pct}%`} note="Of portfolio value, in one day" />
          <RuleTile k="Min price / volume" v={`$${num(rules.min_price)} · ${rules.min_avg_volume.toLocaleString("en-US")}`} note="Average daily shares traded" />
          <RuleTile
            k="Excluded"
            v={rules.excluded_sectors.length ? rules.excluded_sectors.join(", ") : "None"}
            note={rules.excluded_tickers.length ? `Stocks: ${rules.excluded_tickers.join(", ")}` : "No excluded stocks"}
          />
          <RuleTile
            k="Standing instructions"
            v={rules.custom_instructions.length ? `${rules.custom_instructions.length} active` : "None"}
            note={rules.custom_instructions.length ? rules.custom_instructions.join(" · ") : "Set by verified email only"}
          />
        </div>
      </Card>

      <Card id="instruct" title="Change a rule" subtitle="Type a change in plain words. It is handled like an email from Karthik: read by the AI and applied within the safety limits">
        <InstructionForm needsPasscode={!!env.dashboardPasscode()} />
      </Card>

      <Card id="rejected" title="Signals not bought" subtitle="And what we missed: return vs the S&P 500 after the signal">
        {rejected.length === 0 ? (
          <Empty title="No signals turned down yet" icon="x">
            Every signal the system scores but doesn&apos;t buy is listed here with the reason, and what the stock did next.
          </Empty>
        ) : (
          <div className="tw-scroll">
            <table className="tw-t" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "15%" }}>When</th>
                  <th scope="col" style={{ width: "8%" }}>Stock</th>
                  <th scope="col" style={{ width: "15%" }}>Event</th>
                  <th scope="col" className="r" style={{ width: "7%" }}>Score</th>
                  <th scope="col" style={{ width: "25%" }}>Status / reason</th>
                  <th scope="col" className="r" style={{ width: "11%" }}>Next day</th>
                  <th scope="col" className="r" style={{ width: "11%" }}>3 days</th>
                  <th scope="col" style={{ width: "8%" }}>News</th>
                </tr>
              </thead>
              <tbody>
                {rejected.map((s) => (
                  <tr key={s.id}>
                    <td className="n">{noIst(fmtIST(s.created_at))}</td>
                    <th scope="row">
                      <span className="tw-tk">{s.ticker}</span>
                    </th>
                    <td>{ev(s.event_type)}</td>
                    <td className="r">{n(s.score) === null ? <span className="tw-faint">—</span> : Number(s.score).toFixed(2)}</td>
                    <td>
                      <Chip>{s.rejected_reason || (s.status === "rejected" ? "Rejected" : String(s.status ?? "—"))}</Chip>
                    </td>
                    <td className="r">
                      <MiniDiverge v={n(s.outcome_extra_ret_1d)} />
                    </td>
                    <td className="r">
                      <MiniDiverge v={n(s.outcome_extra_ret_3d)} />
                    </td>
                    <td>
                      <Ext href={s.url}>News</Ext>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Row layout="1-1">
        <Card id="trust" title="Source trust" subtitle="Learned nightly, between 0.2 and 1.5">
          {learn.trust.length === 0 ? (
            <Empty title="No trust scores yet" icon="news">
              Each news source starts at its default trust and moves after closed trades.
            </Empty>
          ) : (
            <>
              <div className="tw-legend" style={{ fontSize: 12, marginBottom: 4 }}>
                <span>
                  <i style={{ background: "var(--s1)" }} />
                  Trust, on a 0.2–1.5 scale
                </span>
                <span>
                  <i style={{ background: "var(--ink-2)", width: 2, height: 12 }} />
                  1.0 = neutral
                </span>
              </div>
              {learn.trust.map((r) => (
                <TrustRow key={r.source_kind} name={src(r.source_kind)} trust={Number(r.trust)} n={Number(r.n_trades) || 0} wins={Number(r.wins) || 0} losses={Number(r.losses) || 0} />
              ))}
            </>
          )}
        </Card>
        <Card title="Event types" subtitle="How much each kind of news has moved prices">
          {learn.events.length === 0 ? (
            <Empty title="No event history yet" icon="scoring">
              Past price moves per event type appear here once the event study has run.
            </Empty>
          ) : (
            <div className="tw-scroll">
              <table className="tw-t wrap-h" style={{ minWidth: 460 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "36%" }}>Event</th>
                    <th scope="col" className="r" style={{ width: "14%" }}>Impact</th>
                    <th scope="col" className="r" style={{ width: "16%" }}>Past events</th>
                    <th scope="col" className="r" style={{ width: "18%" }}>Avg 3-day vs S&amp;P</th>
                    <th scope="col" className="r" style={{ width: "16%" }}>Live trades</th>
                  </tr>
                </thead>
                <tbody>
                  {learn.events.map((e) => {
                    const imp = n(e.base_impact);
                    return (
                      <tr key={e.event_type}>
                        <th scope="row">{ev(e.event_type)}</th>
                        <td className="r">
                          {imp === null ? (
                            <span className="tw-faint">—</span>
                          ) : (
                            <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
                              <span className="vz-mini-wl" style={{ width: 40 }}>
                                <i style={{ width: `${Math.min(100, imp * 100).toFixed(0)}%`, background: "var(--s1)" }} />
                              </span>
                              {imp.toFixed(2)}
                            </span>
                          )}
                        </td>
                        <td className="r">{n(e.n_events) ?? <span className="tw-faint">—</span>}</td>
                        <td className="r">{n(e.avg_extra_ret_3d) === null ? <span className="tw-faint">—</span> : <Delta v={n(e.avg_extra_ret_3d)} suffix=" pts" />}</td>
                        <td className="r">{n(e.live_n) ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </Row>

      <Card id="learning" title="What the system learned" subtitle="Nightly, from closed trades">
        <div className="tw-g c-3" style={{ gap: 12 }}>
          <Pane style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p className="tw-ov">Parameter change</p>
            {lastChange ? (
              <>
                <b style={{ fontSize: 14 }}>{paramLabel(lastChange.parameter)}</b>
                <div className="n" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 22, fontWeight: 600 }}>
                  <span className="tw-mute" style={{ textDecoration: "line-through", textDecorationThickness: 1.5 }}>
                    {fmtVal(lastChange.old_value)}
                  </span>
                  <Icon name="arrow" size={18} />
                  <span>{fmtVal(lastChange.new_value)}</span>
                </div>
                {String(lastChange.parameter).startsWith("source_trust:") && n(lastChange.old_value) !== null && n(lastChange.new_value) !== null && (
                  <TrustShift from={Number(lastChange.old_value)} to={Number(lastChange.new_value)} />
                )}
                <span className="tw-cs" style={{ margin: 0 }}>
                  {lastChange.reason} · {fmtDay(lastChange.review_date)}
                  {lastChange.reverted_at ? " · later undone" : ""}
                </span>
              </>
            ) : (
              <span className="tw-cs" style={{ margin: 0 }}>
                No changes yet. The first nightly review runs after the first trades close.
              </span>
            )}
          </Pane>
          <Pane style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p className="tw-ov">Lesson for the AI</p>
            {activeLesson ? (
              <>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, textWrap: "pretty" }}>“{activeLesson.text}”</p>
                <span className="tw-cs" style={{ margin: 0 }}>
                  {activeLesson.status === "active" ? "Active" : "Expired"}
                  {activeLesson.expires_on ? ` until ${fmtDay(activeLesson.expires_on)}` : ""}
                  {activeLesson.evidence_trade_ids?.length ? ` · from trades ${activeLesson.evidence_trade_ids.map((i: number) => `#${i}`).join(", ")}` : ""}
                </span>
              </>
            ) : (
              <span className="tw-cs" style={{ margin: 0 }}>
                No lessons yet. Lessons are written from patterns in closed trades.
              </span>
            )}
          </Pane>
          <Pane style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <p className="tw-ov">Trade reviews</p>
            {learn.mistakes.length ? (
              learn.mistakes.map((m) => (
                <div key={m.mistake_type} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>{m.mistake_type === "none" ? "No mistake" : (MISTAKE_LABELS[m.mistake_type as MistakeType] ?? m.mistake_type)}</span>
                  <b className="n">{m.n}</b>
                </div>
              ))
            ) : (
              <span className="tw-cs" style={{ margin: 0 }}>
                Each closed trade gets a review label after the nightly review.
              </span>
            )}
            <span className="tw-cs tw-hm" style={{ margin: 0 }}>
              Changes are small and bounded. A change that later gets undone is marked “later undone”.
            </span>
          </Pane>
        </div>
      </Card>

      <Row layout="1-1" style={{ alignItems: "start" }}>
        <div className="tw-g" style={{ gap: 16 }}>
          <Card id="rule-history" title="Rule history">
            {ri.versions.length === 0 ? (
              <Empty title="Original pilot rules" icon="safety">
                No rule changes yet. Each verified change by email becomes a new version here.
              </Empty>
            ) : (
              <>
                <RuleWeek
                  days={w.shortDays}
                  versions={[...ri.versions].reverse().map((v) => ({
                    v: `v${v.id}`,
                    pos: w.pos(v.effective_at) ?? 0,
                    when: noIst(fmtIST(v.effective_at)),
                    current: v.id === current?.id,
                  }))}
                />
                <div className="tw-tlv">
                  {ri.versions.map((v) => (
                    <div key={v.id} className="tw-tli">
                      <span className={`vb${v.id === current?.id ? " cur" : ""}`}>v{v.id}</span>
                      <div>
                        <b>{v.summary}</b> {v.source_email_id && <Chip style={{ marginLeft: 4 }}>from email</Chip>}
                        <div className="tw-cs n">{noIst(fmtIST(v.effective_at))}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
          <Card id="inbox" title="Inbox" subtitle="Rule changes by email or from this page">
            {ri.emails.length === 0 ? (
              <Empty title="No emails yet" icon="mail">
                Rule changes sent by email show here with whether they were verified and applied.
              </Empty>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {ri.emails.slice(0, 6).map((m, i) => (
                  <Pane key={i} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                      <div>
                        <b>{m.subject || "(no subject)"}</b>
                        <div className="tw-cs n">
                          From {m.from_addr} · {noIst(fmtIST(m.received_at))}
                        </div>
                      </div>
                      <Tag>{String(m.id ?? "").startsWith("dashboard-") ? "Dashboard" : "Email"}</Tag>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      <Chip style={{ paddingLeft: 4 }}>
                        <StatusIcon kind={m.auth_pass ? "ok" : "fail"} label={m.auth_pass ? "Verified" : "Not verified"} />
                        {m.auth_pass ? "Verified" : "Not verified"}
                      </Chip>
                      {m.classification && <Chip>{String(m.classification).replace(/_/g, " ").replace(/^./, (c: string) => c.toUpperCase())}</Chip>}
                      {m.action_taken && <Chip>{m.action_taken}</Chip>}
                      <Chip style={{ paddingLeft: 4 }}>
                        <StatusIcon kind={m.reply_sent ? "ok" : "unk"} label={m.reply_sent ? "Replied" : "No reply"} />
                        {m.reply_sent ? "Replied" : "No reply"}
                      </Chip>
                    </div>
                  </Pane>
                ))}
              </div>
            )}
            <p className="tw-cs" style={{ marginTop: 12 }}>
              Only verified emails from trusted addresses are acted on. Everything else is logged here.
            </p>
          </Card>
        </div>

        <Card id="health" title="System health">
          <Banner kind={healthKind}>
            <span>
              <b>{healthText}</b>
              {h.lastRun ? ` · last check ${noIst(fmtIST(h.lastRun))}` : " · no job has run yet"}
            </span>
          </Banner>
          <p className="tw-ov" style={{ margin: "18px 0 10px" }}>
            Tonight&apos;s schedule (IST)
          </p>
          <ScheduleStrip lanes={lanes} now={nowH} />
          {h.jobs.length > 0 ? (
            <div className="tw-scroll" style={{ marginTop: 10 }}>
              <table className="tw-t" style={{ minWidth: 360 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "40%" }}>Job</th>
                    <th scope="col" style={{ width: "38%" }}>Last run</th>
                    <th scope="col" style={{ width: "22%" }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {h.jobs.map((j) => {
                    const k: StatusKind = j.status === "error" ? "fail" : j.status === "ok" || j.status === "success" ? "ok" : "unk";
                    return (
                      <tr key={j.job}>
                        <th scope="row" style={{ fontWeight: 500 }}>
                          {String(j.job).replace(/_/g, " ").replace(/^./, (c: string) => c.toUpperCase())}
                          {j.error && <div className="tw-cs" style={{ margin: 0 }}>{String(j.error).slice(0, 140)}</div>}
                        </th>
                        <td className="n">{noIst(fmtIST(j.started_at))}</td>
                        <td>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                            <StatusIcon kind={k} />
                            {k === "ok" ? "OK" : k === "fail" ? "Failed" : String(j.status ?? "Running")}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="tw-cs" style={{ marginTop: 10 }}>
              No job has run yet. Each run is logged here with its status.
            </p>
          )}
          <p className="tw-ov" style={{ marginTop: 18 }}>
            Daily reports
          </p>
          {h.reports.length ? (
            <div className="tw-list" style={{ marginTop: 8 }}>
              {h.reports.slice(0, 5).map((r) => (
                <div key={r.report_date} className="tw-li">
                  <span style={{ flex: 1 }}>
                    <b style={{ fontWeight: 500 }}>{r.subject || `Tripwire daily report · ${fmtDay(r.report_date)}`}</b>
                    <br />
                    <span className="tw-mute" style={{ fontSize: 12 }}>
                      {r.sent_at ? `Sent ${noIst(fmtIST(r.sent_at))}` : "Not sent"}
                    </span>
                  </span>
                  <Link className="tw-ext" href="/reports">
                    Open
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <p className="tw-cs" style={{ marginTop: 8 }}>
              The first daily report is emailed at 19:00 IST.
            </p>
          )}
        </Card>
      </Row>

      <Card id="cost" title="Running cost" subtitle={`Google Gemini · ${money(o.aiCostTotal)} so far`}>
        {c.byDay.length === 0 ? (
          <Empty title="No AI calls yet" icon="cash">
            Every call to the AI model is logged with its tokens and cost, and totalled here by day and by purpose.
          </Empty>
        ) : (
          <div className="tw-g c-3-2" style={{ gap: 28 }}>
            <div>
              <p className="tw-ov" style={{ marginBottom: 8 }}>
                By day
              </p>
              <div className="tw-scroll">
                <table className="tw-t" style={{ minWidth: 440 }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: "28%" }}>Day</th>
                      <th scope="col" className="r" style={{ width: "16%" }}>Cost</th>
                      <th scope="col" className="r" style={{ width: "14%" }}>Calls</th>
                      <th scope="col" className="r" style={{ width: "21%" }}>Tokens in</th>
                      <th scope="col" className="r" style={{ width: "21%" }}>Tokens out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.byDay.map((d) => (
                      <tr key={d.day}>
                        <th scope="row">{fmtDay(d.day)}</th>
                        <td className="r">{money(Number(d.cost), 3)}</td>
                        <td className="r">{Number(d.calls).toLocaleString("en-US")}</td>
                        <td className="r">{Number(d.input_tokens || 0).toLocaleString("en-US")}</td>
                        <td className="r">{Number(d.output_tokens || 0).toLocaleString("en-US")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="tw-ov" style={{ margin: "18px 0 10px" }}>
                Tokens per day
              </p>
              <HBarList
                label="Tokens in and out per day"
                format={(v) => v.toLocaleString("en-US")}
                rows={days.flatMap((d) => [
                  { label: `${weekdayOf(d.day)} in`, value: Number(d.input_tokens || 0), color: "--s1" },
                  { label: `${weekdayOf(d.day)} out`, value: Number(d.output_tokens || 0), color: "--ink-2" },
                ])}
              />
            </div>
            <div>
              <p className="tw-ov" style={{ marginBottom: 10 }}>
                Cost per day
              </p>
              <div style={{ maxWidth: 320, marginBottom: 18 }}>
                <MiniColumns h={110} items={days.map((d) => ({ label: fmtDay(d.day), value: Number(d.cost) }))} label={`Cost per day: ${days.map((d) => `${fmtDay(d.day)} ${money(Number(d.cost), 3)}`).join(", ")}`} />
              </div>
              <p className="tw-ov">By purpose</p>
              <div className="tw-list" style={{ marginTop: 8 }}>
                {c.byPurpose.map((p) => (
                  <div key={p.purpose} className="tw-li">
                    <span style={{ flex: 1 }}>{PURPOSE_LABELS[p.purpose] ?? p.purpose}</span>
                    <span className="tw-mute n" style={{ fontSize: 12 }}>
                      {Number(p.calls).toLocaleString("en-US")} calls
                    </span>
                    <b className="n">{money(Number(p.cost), 3)}</b>
                  </div>
                ))}
              </div>
              {maxDayCost > 0 && <p className="tw-cs">Most expensive day: {money(maxDayCost, 3)}.</p>}
            </div>
          </div>
        )}
      </Card>

      <p className="tw-cs" style={{ margin: "2px 0 0" }}>
        {o.closed ? (
          <>
            Realised P&amp;L across {o.closed} completed trade{o.closed === 1 ? "" : "s"}: <SignedMoney v={realised} />.
          </>
        ) : (
          "Realised P&L appears here once the first trade is sold."
        )}
      </p>
    </>
  );
}

const PURPOSE_LABELS: Record<string, string> = {
  news_analysis: "Reading news (AI analyst)",
  email_filter: "Classifying email",
  lessons: "Nightly review",
  event_study_classify: "Event study",
};

const PARAM_LABELS: Record<string, string> = {
  threshold: "Score threshold",
  stop_loss_pct: "Stop-loss %",
  take_profit_pct: "Take-profit %",
  room_start_pct: "Room-to-move start %",
};

function paramLabel(p: string) {
  if (p.startsWith("source_trust:")) return `Source trust: ${src(p.slice(13))}`;
  if (p.startsWith("impact:")) return `Event impact: ${ev(p.slice(7))}`;
  return PARAM_LABELS[p] ?? p.replace(/_/g, " ");
}

function fmtVal(v: unknown) {
  const x = n(v);
  return x === null ? String(v ?? "—") : x.toFixed(2);
}
