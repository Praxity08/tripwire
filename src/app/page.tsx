import Link from "next/link";
import { AllTrades, tradeViews } from "@/components/AllTrades";
import ReturnChart from "@/components/ReturnChart";
import { Icon } from "@/components/icons";
import { TripwireMark } from "@/components/Logo";
import { TABS } from "@/components/tabs";
import { Card, Delta, Empty, Kpis, MoneyBig, Row, Stat } from "@/components/ui";
import { DivergingBars, PilotWeek, ReturnsKey, Sparkline, TradeProgress20, VsBars, WeekTimeline, WinLossDonut } from "@/components/viz";
import { liveStatus, overview, returnSeries, tradeLog } from "@/lib/dashboard";
import { pilotWeek, weekRows } from "@/lib/week";

export const dynamic = "force-dynamic";

const LOOP = [
  { k: "Wait", d: "Reads every new company story and SEC filing, every 15 minutes, all through the US session." },
  { k: "Trip", d: "Buys only when a specific, checkable event scores above the line and passes ten hard rules." },
  { k: "Explain", d: "Writes down why, in plain words, with the original news link and every score factor." },
  { k: "Reset", d: "Sells at its stop-loss, its target, on bad news, or at the three-day timer. Then learns overnight." },
];

export default async function Home() {
  const [o, series, trades, live, week] = await Promise.all([
    overview().catch(() => null),
    returnSeries().catch(() => []),
    tradeLog().catch(() => []),
    liveStatus().catch(() => ({ marketOpen: null, lastRun: null })),
    pilotWeek().catch(() => null),
  ]);
  const open = live.marketOpen === true;
  const brokerUp = o?.equity != null;
  const target = o?.rules.min_trades_target ?? 20;
  const wins = o?.wins ?? 0;
  const closed = o?.closed ?? 0;
  const losses = closed - wins;
  const diff = o?.returnPct != null && o?.spyReturnPct != null ? o.returnPct - o.spyReturnPct : null;

  const closedTrades = trades.filter((t) => t.status === "closed");
  const returnRows = [
    ...closedTrades.map((t) => ({ label: String(t.ticker), value: Number(t.return_pct), open: false })),
    ...(o?.positions ?? []).map((p) => ({ label: p.symbol, value: Number(p.unrealized_plpc) * 100, open: true })),
  ]
    .filter((r) => Number.isFinite(r.value))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
  const rows = week ? weekRows(week, trades, o?.rules.max_hold_days ?? 3) : [];
  const tradeRows = tradeViews(trades, o?.positions ?? [], week, o?.rules.max_hold_days ?? 3);

  return (
    <>
      <section className="tw-card theme-fade ov-hero" style={{ padding: 0, borderRadius: "var(--r-xl)", overflow: "hidden" }}>
        <div className="ov-grid">
          <div className="ov-copy">
            <p className="tw-kick">Anchorline Capital · news-driven trading pilot</p>
            <h1 className="tw-h1 ov-h">A news event trips it in. A three-day timer trips it out.</h1>
            <p className="tw-sub" style={{ fontSize: 16, maxWidth: 760 }}>
              Tripwire is Anchorline Capital’s night-shift analyst. While Coimbatore sleeps, it reads US company news and SEC filings every 15 minutes,
              buys only when a specific event clears the score and every risk rule, and sells within three trading days. Every trade comes with a written
              reason and the news behind it. It trades a paper account with $100,000 of practice money.
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 26 }}>
              <Link className="tw-btn pri" href="/how-it-works">
                See how it works
                <Icon name="arrow" size={18} sw={2} />
              </Link>
              <Link className="tw-btn sec" href="/karthik">
                Open the dashboard
              </Link>
            </div>
          </div>
          <div className="ov-side">
            <div className="ov-side-tile" aria-hidden="true">
              <TripwireMark size={92} live={open} />
            </div>
            <div className="ov-side-cap">
              <span className="tw-dot" style={open ? undefined : { background: "var(--ink-3)", animation: "none" }} />
              <span>{open ? "On watch · market open" : live.marketOpen === false ? "Resting · market closed" : "Waiting for market status"}</span>
            </div>
          </div>
        </div>
      </section>

      <Kpis cols={4}>
        <Stat
          label="Portfolio value"
          labelExtra={
            brokerUp ? (
              <span className="tw-chip" style={{ height: 20, fontSize: 11, padding: "0 7px" }}>
                live
              </span>
            ) : undefined
          }
          value={brokerUp ? <MoneyBig v={o!.equity} dp={0} /> : <span className="tw-faint">—</span>}
          visual={brokerUp ? <Sparkline series={series.map((p) => p.portfolio)} label="Portfolio, % since start" /> : undefined}
          note={brokerUp ? `Started at $${(o!.start).toLocaleString("en-US")} of practice money` : "Broker figures unavailable right now"}
        />
        <Stat
          label="Since the start"
          value={brokerUp ? <Delta v={o!.returnPct} /> : <span className="tw-faint">—</span>}
          visual={brokerUp ? <VsBars a={o!.returnPct} b={o!.spyReturnPct} /> : undefined}
          note={diff === null ? "Against $100,000 and the S&P 500" : `${diff >= 0 ? "Ahead of" : "Behind"} the S&P 500 by ${Math.abs(diff).toFixed(2)} pts`}
        />
        <Stat
          label="Completed trades"
          value={
            o ? (
              <>
                {closed}
                <small> of {target}</small>
              </>
            ) : (
              <span className="tw-faint">—</span>
            )
          }
          visual={o ? <TradeProgress20 wins={wins} losses={losses} open={o.open} target={target} legend={false} /> : undefined}
          note={`At least ${target} are needed`}
        />
        <Stat
          label="Pilot window"
          value="14–18 Dec"
          visual={week ? <PilotWeek days={week.shortDays} todayIndex={week.todayIndex} progress={week.progress} /> : undefined}
          note="US open ≈ 20:00, close ≈ 02:30 IST"
        />
      </Kpis>

      <Row layout="2-1">
        <Card title="Tonight so far" subtitle="Portfolio vs S&P 500, % since the start">
          <ReturnChart data={series} portfolioLabel="Portfolio" />
        </Card>
        <Card title="Trades so far" subtitle="Win rate and return by trade">
          {returnRows.length === 0 ? (
            <Empty title="No trades yet" icon="news">
              The system buys only when a specific news event clears the score threshold and every risk rule.
            </Empty>
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "center", margin: "6px 0 18px" }}>
                <WinLossDonut wins={wins} losses={losses} size={150} />
              </div>
              <DivergingBars rows={returnRows} />
              <ReturnsKey open={returnRows.some((r) => r.open)} />
            </>
          )}
        </Card>
      </Row>

      <Card
        id="all-trades"
        title="Every trade"
        subtitle={brokerUp ? "Holdings at live broker prices · sold trades at their final result" : "Sold trades at their final result · live prices unavailable right now"}
        right={
          brokerUp ? (
            <span className="tw-chip" style={{ height: 22, fontSize: 11, padding: "0 8px" }}>
              live
            </span>
          ) : (
            <></>
          )
        }
      >
        <AllTrades rows={tradeRows} />
      </Card>

      <Card title="This week" subtitle="Every holding is sold within three trading days">
        {week && rows.length > 0 ? (
          <WeekTimeline days={week.days} todayIndex={week.todayIndex} now={week.now} nowLabel={week.nowLabel} rows={rows} />
        ) : (
          <Empty title="Nothing held yet this week" icon="clock">
            Each holding appears here from the moment it is bought, with the time left before its three-day sell.
          </Empty>
        )}
      </Card>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <h2 className="tw-h2">The idea in four words</h2>
        <div className="tw-g c-4" style={{ gap: 12 }}>
          {LOOP.map((s, i) => (
            <div key={s.k} className="tw-card theme-fade" style={{ display: "flex", flexDirection: "column", gap: 10, padding: 20 }}>
              <span className="mono" style={{ fontSize: 12, color: "var(--brand)", fontWeight: 600 }}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <b style={{ fontFamily: "var(--disp)", fontSize: 24, letterSpacing: "-.02em" }}>{s.k}</b>
              <p className="tw-cs" style={{ margin: 0, fontSize: 13.5 }}>
                {s.d}
              </p>
            </div>
          ))}
        </div>
      </div>

      {TABS.map((g, gi) => {
        const items = g.items.filter((t) => t.href !== "/");
        return (
          <div key={g.group} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <h2 className="tw-h2">{g.group}</h2>
            <div className={`tw-g ${gi === 0 ? "c-4" : "c-3"}`} style={{ gap: 12 }}>
              {items.map((t) => (
                <Link key={t.href} className="tw-card ov-link theme-fade" href={t.href} style={{ display: "flex", flexDirection: "column", gap: 12, padding: "18px 20px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ width: 40, height: 40, borderRadius: 13, background: "var(--surface-2)", display: "grid", placeItems: "center" }}>
                      <Icon name={t.icon} size={20} />
                    </span>
                    <span className="tw-faint">
                      <Icon name="arrow" size={18} />
                    </span>
                  </div>
                  <div>
                    <b style={{ fontSize: 15 }}>{t.label}</b>
                    <p className="tw-cs" style={{ margin: "3px 0 0" }}>
                      {t.blurb}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
