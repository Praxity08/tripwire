-- Anchorline pilot schema (Postgres / Neon). Safe to run more than once.

CREATE TABLE IF NOT EXISTS news_items (
  id            TEXT PRIMARY KEY,              -- source-specific id, e.g. "alpaca:123", "sec:0001234567-26-000123"
  source        TEXT NOT NULL,                 -- "benzinga", "sec"
  source_kind   TEXT NOT NULL,                 -- benzinga_article | press_release | sec_8k | sec_form4 | analyst | rumor
  url           TEXT NOT NULL,
  headline      TEXT NOT NULL,
  summary       TEXT,
  body          TEXT,
  published_at  TIMESTAMPTZ NOT NULL,
  tickers       TEXT[] NOT NULL DEFAULT '{}',
  form_type     TEXT,
  item_codes    TEXT[] NOT NULL DEFAULT '{}',
  insider       JSONB,
  processed     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS news_items_published_idx ON news_items (published_at DESC);
CREATE INDEX IF NOT EXISTS news_items_unprocessed_idx ON news_items (processed) WHERE processed = FALSE;

CREATE TABLE IF NOT EXISTS signals (
  id                    BIGSERIAL PRIMARY KEY,
  news_id               TEXT NOT NULL REFERENCES news_items(id),
  ticker                TEXT NOT NULL,
  event_type            TEXT NOT NULL,
  direction             TEXT NOT NULL,          -- positive | negative | neutral
  impact                NUMERIC,
  size_factor           NUMERIC,
  surprise              NUMERIC,
  surprise_method       TEXT,                   -- calculated | judged
  confidence            NUMERIC,
  source_kind           TEXT NOT NULL,
  source_trust          NUMERIC,
  freshness             NUMERIC,
  room_to_move          NUMERIC,
  market_confirmation   NUMERIC,
  market_regime         NUMERIC,
  corroboration_bonus   NUMERIC NOT NULL DEFAULT 0,
  score                 NUMERIC,
  threshold             NUMERIC,
  reason                TEXT NOT NULL,
  factors_note          TEXT,
  status                TEXT NOT NULL DEFAULT 'new', -- new | shortlisted | traded | rejected | expired
  rejected_reason       TEXT,
  price_at_signal       NUMERIC,
  move_pct              NUMERIC,                -- move since previous close (news direction) when scored
  spy_at_signal         NUMERIC,
  outcome_extra_ret_1d  NUMERIC,
  outcome_extra_ret_3d  NUMERIC,
  model                 TEXT,
  cost_usd              NUMERIC NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS signals_status_idx ON signals (status, created_at DESC);
CREATE INDEX IF NOT EXISTS signals_ticker_idx ON signals (ticker, created_at DESC);

CREATE TABLE IF NOT EXISTS trades (
  id                 BIGSERIAL PRIMARY KEY,
  signal_id          BIGINT NOT NULL REFERENCES signals(id),
  ticker             TEXT NOT NULL,
  qty                INTEGER NOT NULL,
  position_pct       NUMERIC NOT NULL,
  entry_order_id     TEXT,
  client_order_id    TEXT UNIQUE,
  entry_price        NUMERIC,
  entry_at           TIMESTAMPTZ,
  entry_trading_day  DATE NOT NULL,
  stop_price         NUMERIC,
  target_price       NUMERIC,
  exit_order_id      TEXT,
  exit_price         NUMERIC,
  exit_at            TIMESTAMPTZ,
  exit_reason        TEXT,                     -- stop_loss | take_profit | time_limit | bad_news | trim | pilot_end
  pnl                NUMERIC,
  return_pct         NUMERIC,
  spy_entry          NUMERIC,
  spy_exit           NUMERIC,
  extra_ret_vs_spy   NUMERIC,
  mistake_type       TEXT,
  status             TEXT NOT NULL DEFAULT 'pending', -- pending | open | closed | cancelled
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trades_status_idx ON trades (status);

CREATE TABLE IF NOT EXISTS source_trust (
  source_kind  TEXT PRIMARY KEY,
  trust        NUMERIC NOT NULL,
  n_trades     INTEGER NOT NULL DEFAULT 0,
  wins         INTEGER NOT NULL DEFAULT 0,
  losses       INTEGER NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS source_trust_history (
  id           BIGSERIAL PRIMARY KEY,
  source_kind  TEXT NOT NULL,
  trust        NUMERIC NOT NULL,
  trade_id     BIGINT,
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS event_stats (
  event_type          TEXT PRIMARY KEY,
  n_events            INTEGER NOT NULL DEFAULT 0,
  avg_extra_ret_1d    NUMERIC,
  avg_extra_ret_2d    NUMERIC,
  avg_extra_ret_3d    NUMERIC,
  beat_spy_rate       NUMERIC,
  base_impact         NUMERIC NOT NULL,
  live_n              INTEGER NOT NULL DEFAULT 0,
  live_avg_extra_ret  NUMERIC,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS earnings (
  ticker            TEXT NOT NULL,
  report_date       DATE NOT NULL,
  hour              TEXT,
  eps_estimate      NUMERIC,
  eps_actual        NUMERIC,
  revenue_estimate  NUMERIC,
  revenue_actual    NUMERIC,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (ticker, report_date)
);

CREATE TABLE IF NOT EXISTS company_profiles (
  ticker              TEXT PRIMARY KEY,
  name                TEXT,
  market_cap          NUMERIC,                 -- USD
  shares_outstanding  NUMERIC,
  sector              TEXT,
  avg_volume          NUMERIC,                 -- consolidated-equivalent shares/day
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cik_tickers (
  cik     TEXT PRIMARY KEY,                    -- zero-padded 10 digits
  ticker  TEXT NOT NULL,
  name    TEXT
);

CREATE TABLE IF NOT EXISTS macro_calendar (
  id     BIGSERIAL PRIMARY KEY,
  event  TEXT NOT NULL,
  at     TIMESTAMPTZ NOT NULL,
  UNIQUE (event, at)
);

CREATE TABLE IF NOT EXISTS rule_versions (
  id               SERIAL PRIMARY KEY,
  rules            JSONB NOT NULL,
  summary          TEXT NOT NULL,
  source_email_id  TEXT,
  effective_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tuning (
  parameter           TEXT PRIMARY KEY,        -- threshold | stop_loss_pct | take_profit_pct | room_start_pct
  value               NUMERIC NOT NULL,
  min_value           NUMERIC NOT NULL,
  max_value           NUMERIC NOT NULL,
  locked_by_email_id  TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS learning_changes (
  id                  BIGSERIAL PRIMARY KEY,
  review_date         DATE NOT NULL,
  parameter           TEXT NOT NULL,
  old_value           TEXT NOT NULL,
  new_value           TEXT NOT NULL,
  reason              TEXT NOT NULL,
  evidence_trade_ids  BIGINT[] NOT NULL DEFAULT '{}',
  reverted_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lessons (
  id                  BIGSERIAL PRIMARY KEY,
  text                TEXT NOT NULL,
  evidence_trade_ids  BIGINT[] NOT NULL DEFAULT '{}',
  created_on          DATE NOT NULL,
  expires_on          DATE NOT NULL,
  status              TEXT NOT NULL DEFAULT 'active', -- active | expired
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS emails (
  id              TEXT PRIMARY KEY,            -- Message-ID
  from_addr       TEXT NOT NULL,
  subject         TEXT,
  body            TEXT,
  received_at     TIMESTAMPTZ NOT NULL,
  auth_pass       BOOLEAN NOT NULL,
  classification  TEXT NOT NULL,               -- rule_change | unclear | question | other | untrusted
  action_taken    TEXT NOT NULL,
  reply_sent      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_snapshots (
  trading_day     DATE PRIMARY KEY,
  equity          NUMERIC NOT NULL,
  cash            NUMERIC NOT NULL,
  spy_close       NUMERIC,
  ai_cost_usd     NUMERIC NOT NULL DEFAULT 0,
  trades_opened   INTEGER NOT NULL DEFAULT 0,
  trades_closed   INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS equity_points (
  at      TIMESTAMPTZ PRIMARY KEY,
  equity  NUMERIC NOT NULL,
  spy     NUMERIC
);

CREATE TABLE IF NOT EXISTS ai_calls (
  id                 BIGSERIAL PRIMARY KEY,
  job                TEXT NOT NULL,
  purpose            TEXT NOT NULL,
  model              TEXT NOT NULL,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
  cost_usd           NUMERIC NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_calls_created_idx ON ai_calls (created_at DESC);

CREATE TABLE IF NOT EXISTS job_runs (
  id           BIGSERIAL PRIMARY KEY,
  job          TEXT NOT NULL,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ,
  status       TEXT NOT NULL DEFAULT 'running', -- running | ok | skipped | error
  summary      TEXT,
  error        TEXT
);
CREATE INDEX IF NOT EXISTS job_runs_job_idx ON job_runs (job, started_at DESC);

CREATE TABLE IF NOT EXISTS reports (
  id           BIGSERIAL PRIMARY KEY,
  report_date  DATE NOT NULL UNIQUE,
  subject      TEXT NOT NULL,
  body_text    TEXT NOT NULL,
  body_html    TEXT NOT NULL,
  sent_at      TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS seen_filings (
  accession  TEXT PRIMARY KEY,
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
