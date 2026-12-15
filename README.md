# Tripwire

Tripwire is an autonomous, news-driven trading system for the Anchorline Capital pilot. It runs on an **Alpaca paper account** (practice money only). It reads company news and SEC filings, buys US stocks only when a specific event gives a reason, and sells within 3 trading days. It emails a daily report before the US open, follows rule changes emailed by the investment head, and learns from its own trades every night.

The full design (scoring formula, risk rules, learning loop, schedule) is in [ARCHITECTURE.md](ARCHITECTURE.md).

## How it works

```
News (Alpaca/Benzinga) ─┐
SEC 8-K filings ────────┼─► ingest ─► Gemini reads the news ─► code scores 8 factors ─► risk guard ─► Alpaca bracket order
SEC Form 4 insider buys ┘            (event type, direction,     (impact, surprise,         (10 hard rules,
Finnhub earnings data ───────────────► confidence, reason)        trust, freshness, ...)     plain code)
                                                                                               │
Gmail inbox ─► instruction filter (verified senders only) ─► new rule version ─────────────────┘
Nightly review ─► grades trades ─► bounded changes to trust, impact, threshold, stops + lessons for Gemini
```

Gemini judges only what data can't measure: what the news says and how clear it is. Everything numeric (surprise vs estimates, company size, price and volume reaction, position size, every limit) is calculated in code, so no text in a news article or email can push an order past the rules.

## Code map

| Path | What it is |
|---|---|
| `src/lib/config.ts` | Default rules, event types, starting trust and impact |
| `src/lib/scoring.ts` | The 8 scoring factors and position sizing (pure functions) |
| `src/lib/risk.ts` | The risk guard (pure functions) |
| `src/lib/learning-rules.ts` / `learning.ts` | Nightly learning loop: rules and the database job |
| `src/lib/ai.ts` | News analysis, email classification, lessons (Gemini, structured JSON output) |
| `src/lib/ingest.ts`, `sec.ts`, `alpaca.ts`, `finnhub.ts` | Data sources |
| `src/lib/signals.ts` | News → scored signals |
| `src/lib/trading.ts` | Entries, fill syncing, forced/news exits, trims |
| `src/lib/inbox.ts`, `email.ts` | Instruction filter and Gmail |
| `src/lib/report.ts` | Daily email report |
| `src/lib/jobs.ts`, `src/app/api/jobs/[job]` | Scheduled jobs and their secured endpoint |
| `src/app/karthik`, `family`, `anand` | Dashboard views |
| `.github/workflows/cron.yml` | Scheduler (GitHub Actions) |
| `scripts/migrate.ts`, `scripts/event-study.ts` | Database setup and impact calibration |
| `db/schema.sql` | Database schema |

## Setup

1. Create accounts and keys (all free tiers): Alpaca **paper** keys, a Neon Postgres database, a Gemini API key (Google AI Studio), a Finnhub key, and a Gmail account with an app password for the system.
2. Copy `.env.example` to `.env.local` and fill it in. Set the same variables in the Vercel project.
3. Create the tables and defaults (add the week's macro release times if known):
   ```bash
   npm run db:migrate
   ```
4. Calibrate the impact scale from recent news (optional `-- --ai` for Gemini headline labels instead of keywords, well under $1):
   ```bash
   npm run event-study
   ```
5. Deploy to Vercel, then add repository secrets `APP_URL` and `CRON_SECRET` on GitHub so the workflow can call the jobs.
6. Smoke test a job by hand:
   ```bash
   curl -X POST -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/jobs/daily_prep"
   ```

Set `DRY_RUN=true` to score and log signals without placing orders.

## Checks

```bash
npm test
```

```bash
npm run typecheck
```

## Schedule (IST, Mon–Fri)

| Time | Job |
|---|---|
| 17:30 | `daily_prep`: CIK map, earnings calendar |
| 18:00 | `premarket_scan`: overnight news and filings scored |
| 19:00 (19:30 backup) | `daily_report` email |
| 20:15 | `open_entries`: first buys |
| 20:30–02:15, every 15 min | `intraday_cycle` |
| 01:45 | `forced_exits`: positions at their 3-day limit |
| 03:00 | `eod_reconcile`: snapshot, signal outcomes |
| 03:15 | `daily_review`: learning loop |
| hourly, every day | `inbox_check` |
