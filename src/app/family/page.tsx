import { exitPlain, greeting, whyPlain } from "@/components/family/plain";
import { Icon, type IconName } from "@/components/icons";
import ReturnChart from "@/components/ReturnChart";
import {
  Banner,
  BROKER_DOWN,
  Card,
  Delta,
  Empty,
  Ext,
  HoldingTimer,
  Kpis,
  Meter,
  money,
  MoneyBig,
  PageHeader,
  Pane,
  Row,
  signedMoney,
  Stat,
  StopTargetRange,
} from "@/components/ui";
import { DivergingBars, HBarList, Sparkline, VsBars, WeekTimeline } from "@/components/viz";
import { overview, returnSeries, tradeLog } from "@/lib/dashboard";
import { fmtDay } from "@/lib/time";
import { pilotWeek, weekRows } from "@/lib/week";

export const dynamic = "force-dynamic";
export const metadata = { title: "Family view" };

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];
const word = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const tile = (letter: string, size = 42) => (
  <span
    style={{
      flex: `0 0 ${size}px`,
      width: size,
      height: size,
      borderRadius: 14,
      background: "var(--surface-2)",
      display: "grid",
      placeItems: "center",
      fontFamily: "var(--disp)",
      fontWeight: 600,
      fontSize: 17,
    }}
    aria-hidden="true"
  >
    {letter}
  </span>
);

export default async function FamilyPage() {
  const [o, series, trades, w] = await Promise.all([overview(), returnSeries(), tradeLog(), pilotWeek()]);
  const k = o.familyCount;
  const rules = o.rules;
  const share = (v: number | null) => (v === null ? null : v / k);
  const startShare = o.start / k;
  const nowShare = share(o.equity);
  const change = nowShare === null ? null : nowShare - startShare;
  const brokerDown = o.equity === null;
  const startDay = w.shortDays[0] ?? "the start";
  const since = `since ${startDay === "Mon" ? "Monday" : startDay}`;
  const cashPct = o.equity && o.cash !== null ? (o.cash / o.equity) * 100 : null;
  const sparkSeries = series.map((p) => p.portfolio);
  const spySeries = series.map((p) => p.spy).filter((v): v is number => v !== null);

  const openTrades = trades.filter((t) => t.status === "open" || t.status === "pending");
  const closed = trades.filter((t) => t.status === "closed").slice(0, 10);
  const positions = [...o.positions].sort((a, b) => Number(b.market_value) - Number(a.market_value));
  const tradeFor = (sym: string) => openTrades.find((t) => t.ticker === sym);
  const largest = o.equity ? Math.max(0, ...positions.map((p) => (Number(p.market_value) / o.equity!) * 100)) : null;
  const oldestDay = Math.max(0, ...openTrades.map((t) => w.holding(t.entry_day, rules.max_hold_days).day));
  const stopExample = openTrades.find((t) => t.stop_price && t.target_price);
  const stopNow = stopExample ? positions.find((p) => p.symbol === stopExample.ticker) : undefined;

  // A short plain-language note, built only from live figures.
  const note = (() => {
    if (brokerDown) return "Live figures are unavailable for a moment. Nothing about your share has changed because of that; the page updates on the next check.";
    const parts: string[] = [greeting()];
    if (!o.positions.length && !closed.length) parts.push("Nothing has been bought yet, so your whole share is still kept as cash.");
    else if (change !== null) {
      const size = Math.abs(o.returnPct ?? 0) < 1 ? " a little" : "";
      const moved = change >= 0 ? `Your share has grown${size} ${since}` : `Your share is down${size} ${since}`;
      const vs = o.returnPct !== null && o.spyReturnPct !== null ? (o.returnPct >= o.spyReturnPct ? ", slightly ahead of the market" : ", a little behind the market") : "";
      parts.push(`${moved}${vs}.`);
    }
    if (cashPct !== null) parts.push(`About ${cashPct.toFixed(0)}% is kept as cash, so the account can never run out.`);
    return parts.join(" ");
  })();

  const safe: { icon: IconName; title: string; text: string; visual?: React.ReactNode }[] = [
    {
      icon: "cap",
      title: `No single company above ${rules.max_position_pct}%`,
      text: "So one bad stock can’t sink the account.",
      visual:
        largest === null ? undefined : (
          <>
            <Meter value={Math.min(largest, rules.max_position_pct)} max={rules.max_position_pct} marker={rules.max_position_pct} label={`Biggest holding ${largest.toFixed(1)}% of ${rules.max_position_pct}%`} />
            <span className="tw-mute" style={{ fontSize: 11.5 }}>
              {largest > 0 ? `Biggest today: ${largest.toFixed(1)}%` : "Nothing held right now"}
            </span>
          </>
        ),
    },
    {
      icon: "cash",
      title: "Cash is always kept aside",
      text: `At least ${rules.cash_buffer_pct}% stays as cash. The account can never run out of money.`,
      visual:
        cashPct === null ? undefined : (
          <>
            <Meter value={cashPct} max={100} marker={rules.cash_buffer_pct} label={`${cashPct.toFixed(0)}% kept as cash`} />
            <span className="tw-mute" style={{ fontSize: 11.5 }}>
              {cashPct.toFixed(0)}% kept as cash today
            </span>
          </>
        ),
    },
    {
      icon: "news",
      title: `Only on real news, sold within ${rules.max_hold_days} days`,
      text: `Every buy needs a specific news event, and nothing is held longer than ${word(rules.max_hold_days)} trading days.`,
      visual: oldestDay ? (
        <>
          <HoldingTimer day={Math.min(oldestDay, rules.max_hold_days)} max={rules.max_hold_days} />
          <span className="tw-mute" style={{ fontSize: 11.5 }}>
            Oldest holding: day {oldestDay} of {rules.max_hold_days}
          </span>
        </>
      ) : undefined,
    },
    {
      icon: "stop",
      title: "An automatic stop on every trade",
      text: "If a stock falls to its limit, it is sold straight away.",
      visual: stopExample ? (
        <div style={{ maxWidth: 200 }}>
          <StopTargetRange stop={Number(stopExample.stop_price)} target={Number(stopExample.target_price)} entry={Number(stopExample.entry_price) || null} now={stopNow ? Number(stopNow.current_price) : null} width={200} />
        </div>
      ) : undefined,
    },
    { icon: "power", title: "A daily kill-switch", text: `If the whole portfolio falls ${rules.daily_loss_kill_pct}% in a day, buying stops for the day.` },
    { icon: "paper", title: "Practice money only", text: "This is an Alpaca paper account. No real money is used." },
  ];

  const rows = weekRows(w, trades, rules.max_hold_days);

  return (
    <>
      <PageHeader
        kicker="Dashboards · Family"
        title="Your family’s share"
        sub={`${cap(word(k))} families share this pilot equally. Everything on this page is your 1/${k} share, in US dollars.`}
      />

      {brokerDown && <Banner kind="unk">{BROKER_DOWN}</Banner>}

      <section className="tw-card theme-fade" style={{ padding: "28px 30px", borderRadius: "var(--r-xl)" }}>
        <div className="tw-g c-3-2" style={{ gap: 28, alignItems: "end" }}>
          <div>
            <p className="tw-ov">Your share today</p>
            <div className="n" style={{ fontFamily: "var(--disp)", fontSize: 56, fontWeight: 600, letterSpacing: "-.035em", lineHeight: 1.05, marginTop: 8 }}>
              {nowShare === null ? <span className="tw-faint">—</span> : money(nowShare)}
            </div>
            <p style={{ margin: "10px 0 0", fontSize: 16 }}>
              {change !== null && (
                <>
                  {Math.abs(change) < 0.005 ? (
                    <span style={{ fontWeight: 600 }}>No change</span>
                  ) : (
                    <span className={change >= 0 ? "up" : "down"} style={{ fontWeight: 600 }}>
                      {change >= 0 ? "▲ Up" : "▼ Down"} {money(Math.abs(change))}
                    </span>
                  )}{" "}
                  {since} ·{" "}
                </>
              )}
              you started with <b className="n">{money(startShare)}</b>
            </p>
            {!brokerDown && sparkSeries.length > 1 && (
              <div style={{ marginTop: 16, height: 56 }}>
                <Sparkline series={sparkSeries} label={`Your share ${since}, % change`} height={56} />
              </div>
            )}
          </div>
          <div className="tw-quote" style={{ fontSize: 14 }}>
            {note}
            {!brokerDown && (o.returnPct !== null || o.spyReturnPct !== null) && (
              <div style={{ marginTop: 14 }}>
                <VsBars a={o.returnPct} b={o.spyReturnPct} an="You" />
              </div>
            )}
          </div>
        </div>
      </section>

      <Kpis cols={3}>
        <Stat
          label="Change since the start"
          value={<Delta v={o.returnPct} />}
          visual={!brokerDown && sparkSeries.length > 1 ? <Sparkline series={sparkSeries} label={`Your share ${since}, % change`} /> : undefined}
          note={change === null ? "Waiting for live figures" : `${change >= 0 ? "Up" : "Down"} ${money(Math.abs(change))}`}
        />
        <Stat
          label="The S&P 500 over the same days"
          value={<Delta v={o.spyReturnPct} />}
          visual={spySeries.length > 1 ? <Sparkline series={spySeries} color="--s2" label="S&P 500, % since start" /> : undefined}
          note="A simple benchmark: the 500 largest US companies"
        />
        <Stat
          label="Kept as cash"
          value={<MoneyBig v={share(o.cash)} />}
          visual={cashPct === null ? undefined : <Meter value={cashPct} max={100} marker={rules.cash_buffer_pct} label={`${cashPct.toFixed(0)}% kept as cash`} />}
          note="Never invested, so the account can’t run out"
        />
      </Kpis>

      <Card title="Your share vs the S&P 500" subtitle={`Change ${since}, in %`}>
        <ReturnChart data={series} portfolioLabel="Your share" />
      </Card>

      <Row layout="1-1">
        <Card title="Your money, piece by piece" subtitle="Your part in each holding, and the cash kept aside">
          {brokerDown ? (
            <Empty title="Waiting for the broker">Your holdings appear here once live figures are back.</Empty>
          ) : (
            <HBarList
              label={`Your money: ${positions.map((p) => `${p.symbol} ${money(Number(p.market_value) / k)}`).join(", ")}${o.cash !== null ? `, cash ${money(o.cash / k)}` : ""}`}
              rows={[
                ...positions.map((p) => ({ label: p.symbol, value: Number(p.market_value) / k })),
                ...(o.cash !== null ? [{ label: "Kept as cash", value: o.cash / k, color: "--ink-2" }] : []),
              ]}
            />
          )}
        </Card>
        <Card title="How each one is doing" subtitle="Since bought">
          {positions.length ? (
            <>
              <DivergingBars rows={positions.map((p) => ({ label: p.symbol, value: Number(p.unrealized_plpc) * 100 }))} max={Math.max(3, ...positions.map((p) => Math.abs(Number(p.unrealized_plpc) * 100)))} />
              <p className="tw-cs" style={{ marginTop: 14 }}>
                Change in each company’s price since it was bought.
              </p>
            </>
          ) : (
            <Empty title="Nothing invested right now" icon="cash">
              Your whole share is in cash. When Tripwire buys, each company shows here with how it has moved since.
            </Empty>
          )}
        </Card>
      </Row>

      <Card
        title="Where your share is invested right now"
        subtitle={positions.length ? `${cap(word(positions.length))} ${positions.length === 1 ? "company" : "companies"}, each bought because of a specific news event` : "Each holding is bought because of a specific news event"}
      >
        {positions.length ? (
          <div className="tw-g c-3" style={{ gap: 12 }}>
            {positions.map((p) => {
              const t = tradeFor(p.symbol);
              const hold = t ? w.holding(t.entry_day, rules.max_hold_days) : null;
              return (
                <Pane key={p.symbol} style={{ display: "flex", flexDirection: "column", gap: 12, borderRadius: 20 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    {tile(p.symbol[0])}
                    <div>
                      <b style={{ fontSize: 15 }}>{p.symbol}</b>
                      {t && (
                        <div className="tw-mute" style={{ fontSize: 12 }}>
                          Bought {fmtDay(t.entry_day)}
                        </div>
                      )}
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, textWrap: "pretty" }}>{t ? whyPlain(t.event_type) : "Bought on a specific piece of company news."}</p>
                  {t?.reason && (
                    <p className="tw-cs" style={{ margin: 0 }}>
                      {t.reason}
                    </p>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 10, paddingTop: 12, borderTop: "1px solid var(--grid)" }}>
                    <div>
                      <small className="tw-mute" style={{ fontSize: 12 }}>
                        Your part
                      </small>
                      <div className="n" style={{ fontSize: 20, fontWeight: 600 }}>
                        {money(Number(p.market_value) / k)}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <small className="tw-mute" style={{ fontSize: 12 }}>
                        Since bought
                      </small>
                      <div>
                        <Delta v={Number(p.unrealized_plpc) * 100} />
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    {t ? <Ext href={t.url}>Read the news</Ext> : <span />}
                    {hold && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 5, alignItems: "flex-end" }}>
                        <HoldingTimer day={Math.min(hold.day, rules.max_hold_days)} max={rules.max_hold_days} />
                        <span className="tw-mute" style={{ fontSize: 11.5 }}>
                          Day {hold.day} of {rules.max_hold_days}
                          {hold.sellBy ? ` · sold by ${hold.sellBy}` : ""}
                        </span>
                      </div>
                    )}
                  </div>
                </Pane>
              );
            })}
          </div>
        ) : (
          <Empty title="Nothing invested right now" icon="cash">
            Your whole share is in cash. Tripwire only buys when a specific news event gives a clear reason.
          </Empty>
        )}
      </Card>

      <Card title="When each was bought, and when it must be sold" subtitle={`Nothing is kept longer than ${word(rules.max_hold_days)} trading days`}>
        {rows.length ? (
          <WeekTimeline days={w.days} todayIndex={w.todayIndex} now={w.now} nowLabel={w.nowLabel} rows={rows} />
        ) : (
          <Empty title="Nothing bought yet this week">Each purchase shows here as a bar, with the day it must be sold by.</Empty>
        )}
      </Card>

      <Card title="Recent completed trades" subtitle="What happened, and what it meant for your share">
        {closed.length ? (
          <>
            <div className="tw-list">
              {closed.map((t) => {
                const v = Number(t.pnl) / k;
                return (
                  <div className="tw-li" key={t.id} style={{ alignItems: "flex-start" }}>
                    {tile(t.ticker[0])}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b>{t.ticker}</b>
                      <div style={{ fontSize: 13.5 }}>
                        {whyPlain(t.event_type)} <Ext href={t.url}>Read the news</Ext>
                      </div>
                      {t.reason && (
                        <div className="tw-cs" style={{ margin: "2px 0 0" }}>
                          {t.reason}
                        </div>
                      )}
                      <div className="tw-cs" style={{ margin: "2px 0 0" }}>
                        Held {fmtDay(t.entry_day)} → {t.exit_at ? fmtDay(new Date(t.exit_at)) : "—"} · {exitPlain(t.exit_reason)}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <small className="tw-mute" style={{ fontSize: 12 }}>
                        Your share
                      </small>
                      <div className={`n ${v >= 0 ? "up" : "down"}`} style={{ fontSize: 18, fontWeight: 600 }}>
                        {signedMoney(v)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--grid)" }}>
              <DivergingBars money rows={closed.map((t) => ({ label: t.ticker, value: Number(t.pnl) / k }))} />
            </div>
          </>
        ) : (
          <Empty title="No completed trades yet">Each holding is sold within {word(rules.max_hold_days)} trading days. When one is sold, you’ll see what it added to or took from your share.</Empty>
        )}
      </Card>

      <Card title="The safety rules protecting your money" subtitle="Always on, and checked by the system before every trade">
        <div className="tw-g c-3" style={{ gap: 12 }}>
          {safe.map((s) => (
            <Pane key={s.title} style={{ borderRadius: 18, display: "flex", gap: 14, alignItems: "flex-start" }}>
              <span style={{ flex: "0 0 40px", width: 40, height: 40, borderRadius: 13, background: "var(--surface-2)", display: "grid", placeItems: "center" }}>
                <Icon name={s.icon} size={20} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 14.5 }}>{s.title}</b>
                <p className="tw-cs" style={{ margin: "3px 0 0", fontSize: 13.5 }}>
                  {s.text}
                </p>
                {s.visual && <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>{s.visual}</div>}
              </div>
            </Pane>
          ))}
        </div>
      </Card>
    </>
  );
}
