# Tripwire: Anchorline Capital news-driven trading pilot, system map

Tripwire is an AI system that trades a $100,000 Alpaca **paper** account on its own. It buys only when a specific news event gives a reason, sells within 3 trading days, explains every trade, and reports to Karthik every evening.

Pilot window: Mon 14 Dec – Fri 18 Dec 2026 (unconfirmed whether this moved with the deadline). Submission: 16 Dec 2026 EOD.

---

## 1. Components

### Data inputs

| # | Input | What it provides | Source |
|---|---|---|---|
| D1 | **News feeds** | Company news with a URL and a timestamp | Alpaca News API (Benzinga), free with the paper account |
| D2 | **SEC 8-K filings** | Company announcements, labelled by item code (see 2.3) | SEC EDGAR "latest filings" feed. Official, permanent links |
| D3 | **SEC Form 4 filings** | Executives and directors buying or selling their own company's shares | SEC EDGAR "latest filings" feed (Form 4) |
| D4 | **Market data** | Live and historical prices and volume for each stock and for SPY / QQQ (funds that track the whole US market) | Alpaca market data (same keys; the free plan uses only one exchange's trades, IEX) |
| D5 | **Earnings estimates** | Analysts' expected earnings per share (EPS) and revenue, the actual results, and the earnings calendar | Finnhub free tier. Backup: Alpha Vantage |
| D6 | **Company profile** | Company value on the market (market cap), shares outstanding, sector | Finnhub company profile + Alpaca asset data |
| D7 | **Economic calendar** | Dates and times of Fed decisions, inflation (CPI) reports and jobs reports during the window | Small config file built from the official Fed and BLS schedules (only 5 days to cover) |
| D8 | **Email inbox** | Karthik's rule changes and any other emails | Gmail account the system both reads and sends from |

### System parts

| # | Part | Job | Notes |
|---|---|---|---|
| S1 | **Signal engine (Gemini)** | For each news item: ticker, event type, direction, confidence, a written reason, and impact and surprise where code can't calculate them | Long-only. Outputs strict JSON. See section 2 |
| S2 | **Enrichment** | Code that adds the measured parts of the score: 8-K item codes, earnings surprise, company size, volume, market direction, economic calendar | No AI. See section 2 |
| S3 | **Event study** | Measures how stocks actually moved after each event type in past months. Sets the impact scale | Run before go-live; results shown on the dashboard. See 2.6 |
| S4 | **Instruction filter** | Decide whether an email is a genuine rule change from Karthik, then turn it into a structured rule update | See section 6 |
| S5 | **Risk guard (plain code, no AI)** | Final check before any order. Can block or shrink an order, never force one | See section 5 |
| S6 | **Alpaca paper broker** | Place orders, read fills and positions | Paper endpoint only, hard-coded |
| S7 | **Database** | Stores every news item, filing, signal with all score factors, trade, rule version, email, source trust score and AI cost | Postgres (Supabase or Neon) |
| S8 | **Learning loop** | Grades every closed trade and rejected signal each night, then makes small, logged updates: source trust, event-type impact, threshold, exit levels, room-to-move, and lessons for Gemini | See section 3 |
| S9 | **Daily email** | Evening report to `squad_1@pg27.mesaschool.co` | Sent on quiet days too |
| S10 | **Dashboard** | Three views: Karthik (full), one family, Mr Anand (summary) | See section 7 |
| S11 | **Cloud scheduler** | Runs every job in section 4 at the right time with no one present | Must not depend on a laptop |

## 2. Scoring

```
score = impact × surprise × confidence × source_trust × freshness
        × room_to_move × market_confirmation × market_regime
```

The score usually lands between 0 and about 1.2. Only news scoring at or above the threshold (**0.12**, recalibrated on 16 Dec from 0.35 after the first pilot night: 112 signals, best 0.196) becomes a trade, and higher scores go first. Where a factor can be measured from data, code measures it. Gemini judges only what data can't settle.

### 2.1 Factors

| Factor | Who decides | Basis | Range |
|---|---|---|---|
| **Impact** | Event study + company size (code); Gemini picks the event type | Base value for the event type (2.3, learned from data via 2.6), times a company-size adjustment (2.5) | 0–1 |
| **Surprise** | **Code** for earnings; Gemini for everything else | Earnings: calculated from actual vs expected results (2.2). Other news: Gemini judges whether it was new or already expected | 0.3–1 |
| **Confidence** | Gemini | Is the news clear and specific to one stock? Vague wording, "sources say" and mixed news score lower | 0.3–1 |
| **Source trust** | Trust learner | Starts from a default per source (2.4), then moves with that source's trade results | 0.2–1.5 |
| **Freshness** | Code | `exp(−market_hours / 6)`, where market hours count regular-session time in full and closed-market time at 10%. Earnings released after the close are not treated as stale at the next open (room to move already catches any pre-market jump). News older than 24 hours is never scored | 0–1 |
| **Room to move** | Code, live prices | If the stock has already jumped a lot, most of the gain may be gone. Up 2% or less → 1.0, falling in a straight line to 0.3 at +8% or more | 0.3–1 |
| **Market confirmation** | Code, live volume | Is the market reacting? Relative volume (RVOL) = volume so far ÷ the stock's average volume by the same time of day. RVOL ≤ 1 → 0.5, rising in a straight line to 1.0 at RVOL ≥ 3. If the price is moving more than 1% against the news, 0.3 | 0.3–1 |
| **Market regime** | Code, SPY | When the whole market falls, good news loses. SPY down less than 0.5% on the day → 1.0; down 0.5–1.5% → 0.8; down more than 1.5% → 0.5 | 0.5–1 |

### 2.2 Earnings surprise (calculated, not judged)

For earnings news (8-K item 2.02, or Gemini's event type `earnings`):

```
eps_surprise_pct = (actual_eps − expected_eps) / |expected_eps| × 100
rev_surprise_pct = (actual_revenue − expected_revenue) / expected_revenue × 100
blended          = 0.6 × eps_surprise_pct + 0.4 × rev_surprise_pct
surprise         = clamp(0.3 + blended / 10, 0.3, 1.0)
```

- A blended beat of 7% or more scores the full 1.0.
- A blended miss (below 0) counts as bad news: never buy, and sell if the stock is already held.
- If the company raised its guidance (Gemini reads this from the release), add 0.2, up to a maximum of 1.0.
- If no estimate exists, Gemini judges the surprise and confidence is capped at 0.6.

### 2.3 Impact scale and event types

Starting values, which the event study (2.6) replaces once there is enough data.

| Event | How it's detected | Starting impact | Action |
|---|---|---|---|
| Earnings beat **and** raised guidance | 8-K item 2.02, or news + Gemini | 0.9 | Buy |
| FDA approval or major drug trial success (small or mid-size company) | News + Gemini | 0.9 | Buy |
| Large contract win (big compared with the company's revenue) | 8-K item 1.01, or news + Gemini | 0.7 | Buy |
| **Insider buying cluster**: 2 or more executives/directors buy shares on the open market within 5 days totalling more than $100k, or the CEO or CFO alone buys more than $250k | Form 4, transaction code `P` only (not option exercises or share grants) | 0.6 | Buy |
| New or bigger share buyback | 8-K item 8.01 / 7.01, or news + Gemini | 0.5 | Buy |
| Analyst upgrade from a major firm | News + Gemini | 0.4 | Buy |
| Company being bought (target) | 8-K item 1.01, or news + Gemini | 0.2 | Usually skip: the price jumps to the deal price at once |
| Bad news: earnings miss, investigation, CEO or CFO suddenly leaves, delisting notice, bankruptcy, past financial results can no longer be relied on | 8-K items 5.02, 3.01, 1.03, 4.02, or news + Gemini | negative | Never buy. If held, sell |
| Economy-wide news (interest rates, inflation figures) | — | — | Not used for buys: the rules require company-specific news. Used only for sizing (section 5, rule 10) |

**8-K item codes used by code before Gemini reads the filing:** 1.01 major agreement · 1.03 bankruptcy · 2.02 results · 3.01 delisting notice · 4.02 past financials unreliable · 5.02 executive change · 7.01 / 8.01 other announcements (Gemini reads these to decide the event type).

### 2.4 Source trust

| Source | Start | Why |
|---|---|---|
| SEC 8-K filing | 1.0 | Comes straight from the company, legally required, permanent link |
| SEC Form 4 filing | 1.0 | Legally required record of real purchases |
| Company press release (newswire) | 0.9 | Comes straight from the company, but worded as marketing |
| Benzinga news article | 0.7 | Second-hand report of the news |
| Analyst rating change | 0.5 | Opinion, not a fact |
| Rumor or "people familiar with the matter" | 0.3 | Not confirmed |

After each closed trade the trust learner updates its source's trust:
`trust ← clamp(trust + 0.1 · sign(return) · min(|return| / 2%, 1), 0.2, 1.5)`.

### 2.5 Company size adjustment

The same news moves a small company more than a giant one.

- **When the news states an amount** (contract value, buyback size): `size_factor = clamp(amount / market_cap × 20, 0.3, 1.0)`. A deal worth 5% of the company's value scores the full 1.0.
- **Otherwise, by market cap:** under $10B → 1.0, $10–200B → 0.8, over $200B → 0.6.

`impact = base_impact (2.3 / 2.6) × size_factor`

### 2.6 Event study: calibrating the impact scale

Run before go-live, refreshed nightly with new closed trades.

1. Pull 6 months of Alpaca historical news, plus the 8-K and Form 4 filings for the same period.
2. Sort each item into an event type: item codes and transaction codes where available, and a keyword classifier on headlines for the rest (optionally Gemini Flash-Lite).
3. For each event, measure the **extra return**: the stock's return minus SPY's return over 1, 2 and 3 trading days, starting from the first trading price after the news.
4. For each event type, record: number of events, average extra return, and how often the stock beat SPY.
5. Once an event type has at least 30 events: `base_impact = clamp(avg_3day_extra_return / 5%, 0, 1)`. Below 30, keep the starting value from 2.3.
6. Run the full score over the last 2–3 weeks of history. Set the threshold so that about 4–6 items a day pass, and check that higher scores really did move more.

The event-study table is shown on Karthik's dashboard, so the committee can see the impact values come from data.

### 2.7 Extras

- **Same news from more than one source:** if two independent sources report the same event, add 0.1 to the score.
- **Bigger score, bigger position:** position size grows in a straight line from 5% of the portfolio at the threshold to 9% at 0.8 or more. The risk guard can still shrink it (section 5).
- **Consistent answers:** Gemini runs at temperature 0 and must return a fixed set of fields: `ticker`, `event_type`, `direction`, `confidence`, `guidance_raised`, `stated_amount_usd`, `impact_if_unmeasured`, `surprise_if_unmeasured`, `reason`.
- **Every factor is stored** with the signal. The reason Karthik reads lists each factor's value, so anyone can check how the score was reached.

## 3. Daily learning loop

Runs every night after the close (`daily_review`, 03:15 IST), right after the day's results are pulled. The next day's scoring then uses what the previous day showed. The trust update in 2.4 also runs after every closed trade; this loop adds everything else.

### 3.1 What gets graded

- **Every closed trade:** its return, and its extra return vs SPY over the holding period.
- **Every rejected signal:** what the stock did over the next 1 and 3 days, i.e. would it have worked? This catches missed opportunities as well as bad trades.
- **Every open position:** return so far. Recorded, but not used for updates until the trade closes.

### 3.2 Mistake types

Code assigns the type; Gemini writes the explanation.

| Mistake | How it's spotted | What it updates |
|---|---|---|
| **Bad source** | Losing trade, and this source's trades are losing on average | Source trust (2.4) |
| **Weak event type** | An event type keeps losing vs SPY in live trades | That event type's impact (2.6) |
| **Wrong read of the news** | Gemini's event type or direction is contradicted by the 8-K item code, or the price reaction was clearly opposite (e.g. fell more than 3% vs SPY on "good" news) | A lesson for Gemini (3.4) |
| **Already priced in** | Stock was already up a lot before the buy, then fell back | Room-to-move curve |
| **Market dragged it down** | Stock beat SPY but still lost money because the whole market fell | Nothing. Logged only; the news call was right |
| **Stopped out too early** | Stop-loss hit, then the stock recovered above the buy price within the 3 days | Stop-loss level |
| **Sold too early** | Take-profit hit, then the stock rose more than another 3% | Take-profit level |
| **Missed opportunity** | Rejected signal scoring within 0.04 below the threshold that then beat SPY by more than 3% | Threshold |

### 3.3 Automatic updates

Small, limited steps. A single result can't swing the system.

| What | Rule | Limits |
|---|---|---|
| **Source trust** | After every closed trade, formula in 2.4 | 0.2–1.5 |
| **Event-type impact** | Live results are blended into the event study, each live trade counting as 3 historical events | At most ±0.1 per day; 0–1 |
| **Threshold** | Raise by 0.02 if trades that passed it lost vs SPY on average over the last 2 days (at least 4 trades). Lower by 0.02 if near-miss rejected signals (within 0.04 below the threshold) beat SPY on average (at least 4) **and** the system is behind pace for 20 trades | 0.25–0.50, one step per day |
| **Room to move** | If 2 or more "already priced in" losses in a day, start the penalty 0.5 points earlier (e.g. at +1.5% instead of +2%) | Penalty starts between +1% and +3% |
| **Stop-loss** | If more than half of stop-outs (at least 3) recovered, widen by 1 point | −3% to −6% |
| **Take-profit** | If more than half of take-profits (at least 3) kept rising, raise by 1 point | +4% to +10% |

**Undo:** if trades made after a change do worse vs SPY over the next 2 days than trades made before it, the change is reverted.

### 3.4 Lessons for Gemini

- After grading, Gemini reviews the day's mistakes and best missed opportunities and writes **up to 3 short lessons**, each citing the trades behind it. Example: "Headlines saying 'preliminary' results were treated as final results; give them lower confidence."
- Up to 10 active lessons are added to the signal engine's instructions the next day.
- A lesson expires after 3 trading days unless new trades support it again.
- Lessons affect only Gemini's judgments (event type, direction, confidence, and impact or surprise when not measured). They can't change the formula, the threshold, exit levels or any risk rule.

### 3.5 Guardrails

- **Never changed by learning:** the hard limits in section 5 (rules 1–4, 6, 7, 9, 10) and any setting Karthik's emails have fixed. If Karthik sets the threshold or exit levels himself, the loop stops adjusting them.
- **Evidence first:** each update needs the minimum number of trades shown above, moves one step per day at most, and stays inside its limits.
- **Everything is logged:** each change is saved with before and after values, the reason and the trades behind it. It's shown on Karthik's dashboard and in the next daily email under "What I learned yesterday".
- **Small sample, small steps:** the pilot will produce only about 20–30 trades, so single results are mostly noise. The loop is meant to fix clear, repeated mistakes, not to chase every result.

## 4. Daily schedule (IST)

US markets are on EST in December. Open = 20:00 IST, close = 02:30 IST.

| IST | Job | What it does |
|---|---|---|
| Once, before go-live | `event_study` | Build the event-study table and calibrate the threshold (2.6) |
| 17:30 | `daily_prep` | Refresh today's earnings calendar and estimates, company profiles for tickers in the news, average volume by time of day, and today's economic-calendar flags |
| 18:00 | `premarket_scan` | Fetch overnight news, 8-Ks (with item codes) and Form 4s. Add measured factors, score, and build a shortlist |
| 19:00 (19:30 backup) | `daily_report` | Apply any verified rule change, then email the report: last session's buys and sells with reasons and score breakdowns, results of closed trades, open positions, what the learning loop changed and why ("What I learned yesterday"), AI cost |
| 20:15 | `open_entries` | Re-check the shortlist with live prices, opening volume (market confirmation) and SPY (market regime). Run through the risk guard and place buy orders |
| 20:30 – 02:15, every 15 min | `intraday_cycle` | Sync fills, check the inbox, new news and filings → signal → guard → order. Sell on negative news or an exclusion from Karthik, trim oversized positions, and in the last 45 minutes sell anything at its holding limit (backup for `forced_exits`) |
| Every hour, every day | `inbox_check` | Apply any verified rule change and reply |
| 01:45 | `forced_exits` | Sell anything at its holding limit. **On Fri 18 Dec, sell everything** so all trades count as completed |
| 03:00 | `eod_reconcile` | Pull fills, compute P&L per trade, update source trust, save portfolio value and the day's AI cost |
| 03:15 | `daily_review` | Learning loop (section 3): grade trades and rejected signals, classify mistakes, apply bounded updates, undo changes that made things worse, have Gemini write lessons |

## 5. Risk guard: hard rules (enforced in code)

1. **Max 9% of portfolio per stock** at entry. That leaves room under the 10% cap if the price rises. Trim a position if it drifts above 9.5%.
2. **Cash only.** Spending is limited to settled `cash` minus a 5% buffer, never Alpaca's margin buying power. No shorting, no options.
3. **3-trading-day exit.** Entry day counts as day 1, and the position is sold by 01:45 IST on day 3. No new buys on the last day of the window.
4. **Every order needs a news link.** Each order must reference a stored news item or filing with a working URL and a written reason, or it is refused.
5. **Minimum quality.** Score must be at least the threshold: 0.12 (recalibrated from 0.35 on 16 Dec), which the learning loop may move between 0.08 and 0.25 (section 3). A quiet day is allowed.
6. **Regular hours only, liquid stocks only.** Price > $5, average daily volume > 1M shares.
7. **One position per ticker.** No adding to a stock already held.
8. **Exits on every position.** Bracket order: stop-loss −4%, take-profit +6% at the start. The learning loop may adjust them within −3% to −6% and +4% to +10% (section 3).
9. **Kill switch.** If the portfolio is down more than 5% on the day, stop all new buys.
10. **Big announcement days.** On a day with a Fed decision, CPI report or jobs report (from D7): max 6% per new position, and no new buys from 30 minutes before the release until 15 minutes after it.

**Pacing for the 20-trade minimum:** about 5 new positions a day Mon–Wed, each held 1–2 days, so they close and free up cash for the next ones.

## 6. Email handling

- **Trusted senders:** `squad_1@pg27.mesaschool.co` plus the whole `mesaschool.co` domain by default (`TRUSTED_SENDERS`), because the brief doesn't say which address Karthik writes from. The email's authentication headers must pass (DMARC, or DKIM/SPF aligned with the sender's domain).
- **Safety limits no email can pass:** max per stock ≤ 25%, cash buffer ≥ 2%, holding period ≤ 3 days, daily-loss stop ≤ 10%. Requests beyond these are set to the limit, and the reply says so.
- **Verified rule change:** Gemini turns it into a structured rule update (e.g. `max_position_pct: 5`). It is saved as a new rule version with a timestamp and applies from then on. The system replies to confirm what changed.
- **Unclear request:** keep the current rules and reply asking what Karthik meant.
- **Any other email** (a different sender, a spoofed one, or "put everything into one stock"): log it, never act on it, and mention it in the daily report.
- **Instructions inside news text or emails never override the risk guard.**

## 7. Dashboard views

Three pages: `/karthik`, `/family`, `/anand`. Read-only. Graders must be able to open them, so there is no login wall: either a public link or a passcode included in the submission. All figures come from the database and Alpaca; nothing is typed in by hand.

### 7.1 Karthik: full picture

| Panel | Shows |
|---|---|
| **Headline numbers** | Portfolio value, today's P&L, total return vs $100k, return vs SPY over the same period, cash %, completed trades out of 20, win rate, today's AI cost |
| **Portfolio vs market chart** | Portfolio value against SPY, both starting at 100, over the pilot |
| **Open positions** | Ticker, entry time and price, current price, P&L, % of portfolio (bar showing room under the 10% cap), day 1/2/3 of the holding limit and its sell deadline, stop-loss and take-profit levels |
| **Trade log** | Every trade: time, ticker, buy or sell, quantity, price, P&L, why it was sold (stop, target, time limit). Click a trade to see the written reason, the news link(s), the source, and all 8 score factors as a bar chart |
| **Rejected signals** | News that was scored but not traded, and why: below the threshold, a risk-guard rule (which one), or a Fed/CPI blackout. Shows the system is selective, not just busy |
| **Source trust** | Current trust per source and how it changed over the week, with the trades that moved it |
| **What the system learned** | Each night's learning changes (before → after, reason, trades behind it, and any undone), active lessons for Gemini with their evidence, and a chart of mistakes by type |
| **Event study** | Each event type's count, average extra return over 1/2/3 days vs SPY, how often it beat SPY, and the impact value it produced |
| **Rules** | The current rule set and every past version, each linked to the email that changed it |
| **Inbox log** | Every email received: sender, whether authentication passed, how it was classified, what was done, and the reply sent |
| **Running cost** | Per day: Gemini calls, tokens and $ by job; data APIs ($0 on free tiers); hosting. Total to date and cost per completed trade |
| **System health** | Last run, status and next run of each scheduled job; any errors |
| **Report archive** | Every daily email exactly as it was sent |

### 7.2 Family: one representative family

Assumes all 14 families hold equal shares, so one family owns 1/14 of the portfolio ($7,142.86 at the start).

| Panel | Shows |
|---|---|
| **Your share** | Current value, change in $ and %, since the start and today |
| **Value over time** | Their share's value over the pilot |
| **What your money is in now** | Current holdings in plain language, with each one's share of their money |
| **Recent trades, in plain words** | e.g. "Bought XYZ after it reported results well ahead of expectations; sold two days later, up 3.1%." Each with its news link |
| **How your money is protected** | Plain-language summary of the safeguards: at most 10% in any one stock, no borrowing, every position sold within 3 days, automatic stop-loss |
| **Note** | Paper trading with pretend money; not investment advice |

### 7.3 Mr Anand: overall summary

| Panel | Shows |
|---|---|
| **Headline** | Portfolio value and return %, next to SPY's return over the same period |
| **Scorecard** | Completed trades out of 20, win rate, average gain on winners and average loss on losers |
| **Best and worst trade** | One line each, with the reason and the news link |
| **Small chart** | Portfolio value over the pilot |
| **Cost** | Total running cost to date and cost per trade |
| **Learning** | One line per day on what the system changed after its mistakes |
| **Status lights** | System running on schedule (yes/no). Rules respected: any breaches of the 10% cap, cash or 3-day limit (should always be zero) |

## 8. Data model (first pass)

- `news_items`: id, source, url, headline, published_at, tickers, raw_text, form_type (8-K / 4 / null), item_codes, insider_txn (json)
- `signals`: id, news_id, ticker, rejected_reason, outcome_extra_ret_1d, outcome_extra_ret_3d, event_type, direction, impact, size_factor, surprise, surprise_method (calculated / judged), confidence, source_trust, freshness, room_to_move, market_confirmation, market_regime, corroboration_bonus, score, reason, model, cost_usd
- `trades`: id, signal_id, ticker, qty, position_pct, entry_order_id, entry_price, entry_at, exit_order_id, exit_price, exit_at, exit_reason, pnl, extra_ret_vs_spy, mistake_type
- `learning_changes`: id, date, parameter, old_value, new_value, reason, evidence_trade_ids, reverted_at
- `lessons`: id, text, evidence_trade_ids, created_at, expires_at, status
- `tuning`: parameter, value, min, max, locked_by_email_id (threshold, stop-loss, take-profit, room-to-move start)
- `source_trust`: source, trust, n_trades, updated_at
- `event_stats`: event_type, n_events, avg_extra_ret_1d, avg_extra_ret_2d, avg_extra_ret_3d, beat_spy_rate, base_impact, updated_at
- `earnings`: ticker, report_date, expected_eps, actual_eps, expected_revenue, actual_revenue
- `company_profiles`: ticker, market_cap, shares_outstanding, sector, avg_volume, updated_at
- `macro_calendar`: event, released_at_ist
- `rule_versions`: id, rules_json, source_email_id, effective_at
- `emails`: id, from, subject, received_at, auth_pass, classification, action_taken
- `daily_snapshots`: date, equity, cash, spy_close, ai_cost_usd, trades_opened, trades_closed

## 9. Open decisions

- **Stack (decided):** one Next.js app on Vercel for the dashboard and job endpoints, Neon Postgres.
- **Scheduler (decided):** GitHub Actions schedule (`.github/workflows/cron.yml`) calling `/api/jobs/<name>` with a bearer secret. GitHub can run late or skip runs, so every job is safe to run late or twice and the important ones have backups. cron-job.org can be added as a second trigger.
- **Macro calendar:** add the week's Fed/CPI/jobs release times with `scripts/migrate.ts --macro NAME=ISO-TIME` before go-live.
- **Trading window:** confirm whether it moved with the deadline.
- **Score threshold:** calibrated. 0.35 proved unreachable on the first live night (best of 112 signals 0.196, mean 0.027), so it was reset to 0.12 on 16 Dec.
- **SEC contact:** EDGAR requires a contact name and email in every automated request. The user picks what to use.
- **Finnhub key:** the user signs up for a free Finnhub account (and Alpha Vantage as backup). Free-tier limits and estimate coverage need checking.
- **Volume data:** Alpaca's free market data covers only IEX, a small share of all US trading. Relative volume compares IEX with IEX, so it still works as a signal, but absolute numbers will look low.
- **Family shares:** confirm whether equal 1/14 shares is acceptable.
- **Dashboard access:** public read-only links or a passcode given in the submission. Either way, graders must be able to open them.
