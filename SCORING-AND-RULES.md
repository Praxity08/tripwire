# How Tripwire scores a stock before buying it, and the rules every buy must pass

Tripwire is Anchorline Capital's news-driven trading pilot. It runs on an Alpaca **paper** account with $100,000 of practice money, from 14 to 18 Dec 2026.

This file explains the two gates every buy goes through:

1. **The score.** How strongly a specific news event should move a stock, and how much of that move may be left.
2. **The rules.** Ten hard checks plus Karthik's own limits. One failure is enough to skip the trade.

The values are the ones in force on **Fri 18 Dec 2026, 18:30 IST** (rule version 4). The code is the source of truth:
- the score: `src/lib/scoring.ts` and `src/lib/signals.ts`
- the rules: `src/lib/risk.ts`
- the settings: `src/lib/config.ts`

---

## 1. From news to a candidate

Every 15 minutes during the US session (about 20:00–02:30 IST), and in a scan at 18:00 IST, Tripwire reads:

- Alpaca/Benzinga company news
- SEC 8-K filings (company announcements)
- SEC Form 4 filings (insider trades)

For each story:

1. **Tradable stocks only.** The stock must be an active US equity on NYSE, NASDAQ, ARCA, AMEX or BATS. A story can name up to 5 stocks.
2. **The AI reads the story.** Gemini reads the headline and text, plus the full filing for an 8-K. It returns, for each stock:

| What the AI judges | Range | Meaning |
|---|---|---|
| Event type | earnings, FDA approval / trial success, contract win, insider buying, buyback, analyst upgrade, acquisition target, bad news, macro, other | What happened |
| Direction | positive / negative / neutral | Good or bad for the stock |
| Confidence | 0.3–1.0 | How clear, specific and checkable the news is |
| Impact estimate | 0–1 | How much this kind of event should move this stock |
| Surprise estimate | 0.3–1 | How unexpected it is; widely expected news scores low |
| Stated amount | $ or none | E.g. a contract's value, used for the size factor |
| Rumor / analyst / press release | yes or no | Decides which source-trust value applies |
| Reason | text | One or two plain sentences, kept with the trade |

**Insider buying is scored without the AI.** For a Form 4 open-market purchase, code sets:
- **confidence:** 0.9
- **surprise:** 0.9 for a buy of $1M or more, 0.7 for $250k or more, else 0.5
- **impact:** 0.6 if 2 or more insiders bought within 14 days, 0.5 for a CEO or CFO, else 0.35

**Code checks some of the AI's answers:**
- **Earnings:** when analysts' estimates exist, surprise is *calculated*, not judged. It blends EPS (60%) and revenue (40%) against the estimates, plus 0.2 if guidance was raised. A miss without raised guidance becomes *bad news*. Lowered guidance becomes *negative*. Without estimates, confidence is capped at 0.6.
- **FDA approval / trial success:** the label is kept only if the text states a **US FDA approval, clearance or authorisation**, or a **successful Phase 3 (pivotal) trial**. Otherwise the story becomes *other* and is never bought. This rejects Phase 1/2 data, filings, PDUFA dates, Breakthrough designations and non-US approvals. (`src/lib/labels.ts`, added 16 Dec)

**Only some stories can ever be bought.** The story must be **positive** and one of these 7 event types:

> earnings · FDA approval / trial success · contract win · insider buying · buyback · analyst upgrade · acquisition target

Bad news, economy-wide (macro) news and "other" score **0**. Bad news is still used, but only to *sell* a stock already held.

---

## 2. The score

The score is the product of eight factors, each from 0 to about 1. A bonus of 0.1 is added when another source confirms the story:

```
score = impact × surprise × confidence × source trust
        × freshness × room to move × market confirmation × market regime
        + corroboration bonus (0.10, only if the product is above 0)
```

Because the factors multiply, one weak factor pulls the whole score down. A strong event that's old news, or a stock that has already jumped, scores low.

### The eight factors

| Factor | How it's worked out | Range |
|---|---|---|
| **Impact** | The event type's base impact × a company-size factor. While an event type has fewer than 30 measured events (true for all of them so far), base impact = the average of the event type's starting value and the AI's impact estimate. | 0–1 |
| **Surprise** | Calculated from estimates for earnings; otherwise the AI's estimate | 0.3–1 |
| **Confidence** | The AI's confidence (0.9 for insider buying) | 0.3–1 |
| **Source trust** | How reliable this kind of source has proved. Starts at the values below, and is updated each night from trade results. | 0.2–1.5 |
| **Freshness** | `e^(−hours old ÷ 6)`. Market hours count fully; hours with the market closed count at 10%, so overnight news isn't stale at the open. | 0–1 |
| **Room to move** | How far the stock has already moved in the news direction today. Up to +2%: 1.0. Then falling in a straight line to 0.3 at +8% or more. | 0.3–1 |
| **Market confirmation** | Today's volume against normal volume by this time of day (relative volume, RVOL). RVOL 1 or less: 0.5; 3 or more: 1.0; in between, in a straight line. **0.3** if the price is moving more than 1% *against* the news. 0.75 before the open (rechecked at entry). | 0.3–1 |
| **Market regime** | How the S&P 500 (SPY) is doing today. Down less than 0.5%: 1.0; down 0.5–1.5%: 0.8; down more: 0.5. | 0.5–1 |
| **Corroboration bonus** | +0.10 if a *different* source covered the same stock in the last 24 hours | 0 or 0.1 |

**Starting impact by event type** (the AI's estimate is averaged with these until 30 events are measured):

| Event | Starting impact | Current base value |
|---|---:|---:|
| Earnings | 0.9 | 1.0 |
| FDA approval / trial success | 0.9 | 1.0 |
| Contract win | 0.7 | 0.8 |
| Insider buying | 0.6 | 0.6 |
| Buyback | 0.5 | 0.5 |
| Analyst upgrade | 0.4 | 0.4 |
| Acquisition target | 0.2 | 0.2 |

**Company-size factor** (multiplies impact):
- **Stated amount known** (such as a contract's value): amount ÷ market value × 20, kept between 0.3 and 1.
- **No stated amount:** 1.0 under $10B market value, 0.8 for $10–200B, 0.6 above $200B, and 0.9 if unknown.

**Source trust** (starting value → now, after this week's trades):

| Source | Start | Now |
|---|---:|---:|
| SEC 8-K filing | 1.0 | 1.2 |
| Company press release | 0.9 | 1.1 |
| SEC Form 4 filing | 1.0 | 1.0 |
| Benzinga news article | 0.7 | 0.8 |
| Analyst rating change | 0.5 | 0.5 |
| Rumor / unconfirmed report | 0.3 | 0.3 |

### Scored twice: when the news arrives, and just before buying

A story that clears the threshold is **shortlisted**. Just before placing the order, Tripwire recalculates the four market factors with live prices: freshness, room to move, market confirmation and market regime. A stock that has already run up, or a market that has turned down, can drop out at this point. The numbers in section 5 are these final, at-entry values.

### The threshold

A stock must score **at least 0.11** (rule 5). The nightly learning step tunes the threshold between **0.08 and 0.25**, based on how past signals turned out and on whether the pilot is behind its 20-trade target. Karthik can set it between **0.10 and 0.90**. It started at 0.35 and was lowered to 0.11 at 12:02 IST on 16 Dec, after two nights with no buys.

### Worked example: WULF, bought Thu 17 Dec 21:33 IST

| Impact | Surprise | Confidence | Source trust | Freshness | Room to move | Market confirmation | Market regime |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.80 | 0.90 | 0.95 | 0.90 | 0.776 | 0.671 | 0.597 | 1.00 |

```
0.80 × 0.90 × 0.95 × 0.90 × 0.776 × 0.671 × 0.597 × 1.00 = 0.191
0.191 + 0.10 corroboration bonus                           = 0.291   (threshold 0.11 → passes)
```

---

## 3. How much it buys

The position size grows with the score. A score at the threshold gets **5%** of the portfolio, rising in a straight line to **9%** at a score of 0.8. (9% is the 10% cap minus a 1% buffer, so a rise doesn't breach the cap.)

```
size % = 5 + (9 − 5) × (score − threshold) ÷ (0.8 − threshold)
WULF:    5 + 4 × (0.291 − 0.11) ÷ (0.8 − 0.11) = 6.05%   (bought: 6.05% of the fund)
```

The size is then reduced if:
- **It's a major-announcement day** (Fed, CPI or jobs report): at most 6% per position.
- **There isn't enough cash:** the size shrinks to fit the cash available above a 5% buffer.

The order is for whole shares, as a **bracket order**: the stop-loss and take-profit are attached from the start.

---

## 4. The rules every buy must pass

Checked in this order. **One failure is enough**, and the rule and reason are logged against the signal.

| # | Rule | Value now | Blocks when |
|---|---|---|---|
| – | **Market hours** | Regular session only | The market is closed. No buys in the first 10 minutes or the last hour of the session either. |
| 3 | **Last pilot day** | Fri 18 Dec | The pilot already has **20 trades**, or it's less than **2.5 hours before the close** (00:00 IST). Otherwise catch-up buys are allowed (added 17 Dec). |
| 4 | **News link and reason** | Required | The order has no stored news link or written reason |
| K | **Karthik's exclusions** | None set | The stock or its sector is excluded, or the event type isn't allowed |
| 5 | **Minimum score** | **0.11** | The score is below the threshold |
| 6 | **Liquid stocks** | Price ≥ **$5**; average volume ≥ **1,000,000** shares a day | Price too low, average volume unknown, or under the minimum (20-day average, estimated for the whole US market) |
| 7 | **One position per stock** | — | The stock is already held, or a buy order for it is pending |
| L | **Position limits** | ≤ **20** held at once; ≤ **14** new buys a day | Either limit is reached (raised from 12 and 8 on 17 Dec). The signal stays shortlisted and can be bought later. |
| 9 | **Daily loss limit** | **5%** | The portfolio is down 5% or more today. All new buying stops. |
| 10 | **Big announcements** | 30 min before → 15 min after | A Fed, CPI or jobs release is close. On those days new positions are capped at 6%. |
| 1 | **Per-stock cap** | **10%** of the portfolio | The size works out to 0, or the final order would exceed 10% |
| 2 | **Cash only** | **5%** cash buffer | Less than one share is affordable from settled cash above the buffer. No margin, short selling or options, ever. |

### Rules that apply after the buy

| # | Rule | Value now |
|---|---|---|
| 8 | **An exit on every position** | Stop-loss **−4%**, take-profit **+6%**, attached to the order |
| 3 | **Holding limit** | Sold within **3 trading days** (the buy day is day 1), by 01:45 IST on the last day. Everything still held is sold at the end of the pilot. |
| – | **Bad news** | A held stock is sold when negative news about it is scored |
| – | **Karthik's exclusions** | A held stock in a newly excluded stock or sector is sold |
| 1 | **Trim** | A position that grows past the 10% cap is trimmed back to 9% |

### What can change these values

| Who | What | Limits |
|---|---|---|
| **Karthik** (email from a trusted address, or the box on his dashboard page) | Any rule above, as a new rule version | Per-stock cap 1–25%; cash buffer ≥ 2%; holding ≤ 3 days; daily loss limit ≤ 10%; price ≥ $1; threshold 0.10–0.90; stop-loss 1–15%; take-profit 1–30% |
| **Nightly learning** | Threshold (0.08–0.25), stop-loss (3–6%), take-profit (4–10%), room-to-move start (1–3%), source trust (0.2–1.5) | Never changes Karthik's rules |
| **Fixed in code** | Paper account only; no margin, shorts or options | Nothing can change these |

---

## 5. Every stock bought so far, with its score

All 18 trades in the pilot as of **Fri 18 Dec, 18:30 IST**. The factors are the at-entry values. Each score passed the 0.11 threshold in force when it was bought.

| # | Stock | Bought (IST) | Event | Impact | Surprise | Confidence | Source trust | Freshness | Room to move | Market confirmation | Market regime | Bonus | **Score** | Size | Result |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | ALKS (Alkermes Plc) | 16 Dec 20:15 | FDA approval / trial | 0.90 | 0.80 | 0.95 | 1.00 | 0.92 | 0.30 | 1.00 | 1.00 | 0 | **0.189** | 5.4% | Sold, take-profit ▲ 5.79% |
| 2 | BRSL (Brightstar Lottery PLC) | 16 Dec 20:15 | Insider buying | 0.47 | 0.90 | 0.90 | 1.00 | 0.92 | 0.79 | 0.75 | 1.00 | 0 | **0.212** | 5.6% | Held |
| 3 | CRTO (Criteo SA (Pre-Reincorporation)) | 16 Dec 22:16 | Acquisition target | 0.20 | 0.80 | 0.90 | 0.70 | 0.96 | 0.63 | 1.00 | 1.00 | +0.10 | **0.161** | 5.3% | Held |
| 4 | SRE (Sempra) | 16 Dec 23:32 | Analyst upgrade | 0.32 | 0.50 | 0.80 | 0.50 | 0.56 | 1.00 | 0.50 | 1.00 | +0.10 | **0.118** | 5.0% | Held |
| 5 | APP (AppLovin Corporation) | 16 Dec 23:47 | Analyst upgrade | 0.32 | 0.50 | 0.80 | 0.50 | 0.54 | 1.00 | 0.68 | 1.00 | +0.10 | **0.123** | 4.8% | Held |
| 6 | FRVO (Fervo Energy Co) | 17 Dec 00:18 | Contract win | 0.70 | 0.80 | 0.90 | 0.90 | 0.49 | 0.30 | 0.74 | 1.00 | +0.10 | **0.150** | 5.2% | Sold, take-profit ▲ 6.10% |
| 7 | XE (X-Energy Inc) | 17 Dec 00:18 | Contract win | 0.70 | 0.60 | 0.70 | 0.90 | 0.49 | 1.00 | 0.30 | 1.00 | +0.10 | **0.139** | 5.2% | Sold, take-profit ▲ 5.87% |
| 8 | QBTS (D-Wave Quantum Inc.) | 17 Dec 00:18 | Contract win | 0.21 | 0.80 | 0.90 | 0.70 | 0.49 | 1.00 | 0.50 | 1.00 | +0.10 | **0.126** | 5.1% | Sold, take-profit ▲ 5.84% |
| 9 | KMX (Carmax Inc) | 17 Dec 20:15 | Earnings | 0.27 | 1.00 | 0.95 | 1.10 | 0.92 | 0.73 | 1.00 | 1.00 | +0.10 | **0.290** | 6.0% | Sold, take-profit ▲ 5.79% |
| 10 | ACN (Accenture PLC) | 17 Dec 20:15 | Earnings | 0.72 | 0.39 | 0.95 | 1.10 | 0.91 | 1.00 | 0.30 | 1.00 | +0.10 | **0.181** | 5.3% | Held |
| 11 | STLD (Steel Dynamics Inc) | 17 Dec 20:18 | Earnings | 0.27 | 0.70 | 0.60 | 1.10 | 0.99 | 1.00 | 0.30 | 1.00 | +0.10 | **0.137** | 5.1% | Held |
| 12 | CTAS (Cintas Corporation) | 17 Dec 20:46 | Earnings | 0.72 | 0.54 | 0.95 | 0.90 | 0.88 | 0.95 | 0.50 | 1.00 | +0.10 | **0.239** | 5.7% | Held |
| 13 | MDA (Mda Space Ltd) | 17 Dec 21:18 | Contract win | 0.70 | 0.70 | 0.80 | 0.90 | 0.81 | 0.90 | 0.50 | 1.00 | 0 | **0.129** | 5.1% | Held |
| 14 | WULF (TeraWulf Inc.) | 17 Dec 21:33 | Contract win | 0.80 | 0.90 | 0.95 | 0.90 | 0.78 | 0.67 | 0.60 | 1.00 | +0.10 | **0.291** | 6.0% | Held |
| 15 | BA (Boeing Co) | 17 Dec 21:47 | Contract win | 0.56 | 0.80 | 0.90 | 0.70 | 0.96 | 1.00 | 0.56 | 1.00 | 0 | **0.153** | 5.2% | Held |
| 16 | SNPS (Synopsys, Inc.) | 17 Dec 21:47 | Buyback | 0.29 | 0.60 | 1.00 | 0.70 | 0.96 | 0.67 | 0.50 | 1.00 | +0.10 | **0.139** | 5.1% | Held |
| 17 | ALL (Allstate Corp) | 17 Dec 23:47 | Buyback | 0.50 | 0.70 | 1.00 | 0.90 | 0.53 | 0.90 | 0.71 | 1.00 | +0.10 | **0.208** | 5.4% | Held |
| 18 | KMX (Carmax Inc) | 18 Dec 01:18 | Earnings | 0.90 | 1.00 | 0.90 | 0.90 | 0.88 | 0.30 | 1.00 | 1.00 | +0.10 | **0.293** | 6.0% | Held |

**Reading the table:**
- **Several weak factors still clear the bar.** SRE and APP are analyst upgrades, the lowest starting impact (0.4) and source trust (0.5) of any buyable type. They cleared 0.11 only through the +0.10 corroboration bonus.
- **Room to move cuts stocks that already moved.** ALKS, and KMX on 18 Dec, had room to move at **0.3**, because they'd jumped 8% or more before the buy. Both still scored enough.
- **ALKS was labelled an FDA approval for Phase 2 trial results.** The label check added on 16 Dec would now reject it. It was kept, and sold at its take-profit.
- **All 5 completed trades so far hit their +6% take-profit.**
