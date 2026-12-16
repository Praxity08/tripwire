// Central access to environment variables. Read lazily so builds work without secrets.

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

export const env = {
  databaseUrl: () => required("DATABASE_URL"),

  alpacaKey: () => required("ALPACA_API_KEY_ID"),
  alpacaSecret: () => required("ALPACA_API_SECRET_KEY"),
  // Paper trading only. Hard-coded so the system can never reach a live account.
  alpacaTradingBase: "https://paper-api.alpaca.markets",
  alpacaDataBase: "https://data.alpaca.markets",
  alpacaFeed: () => optional("ALPACA_DATA_FEED", "iex"),
  // Share of consolidated US volume seen on the free IEX feed, used to compare IEX volume
  // with consolidated-volume rules. Ignored when ALPACA_DATA_FEED=sip.
  iexVolumeShare: () => Number(optional("IEX_VOLUME_SHARE", "0.025")),

  finnhubKey: () => process.env.FINNHUB_API_KEY || "",
  secUserAgent: () => required("SEC_USER_AGENT"),

  geminiKey: () => required("GEMINI_API_KEY"),
  // Reads news (many calls a day). Tested 13 Dec: same answers as 3.8 Flash in ~4s instead of ~50s.
  aiModel: () => optional("GEMINI_MODEL", "gemini-3.5-flash-lite"),
  // Karthik's emails and nightly lessons (few calls, more care; ~15-50s is fine here).
  aiCarefulModel: () => optional("GEMINI_CAREFUL_MODEL", "gemini-3.8-flash"),
  // Fast model used when the chosen one is slow, rate-limited or down.
  aiFallbackModel: () => optional("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite"),
  // Gemini requests allowed per minute (the free tier's limit is low). Calls are spaced to stay under it.
  aiRpm: () => Math.max(1, Number(optional("GEMINI_RPM", "12"))),
  // Bulk headline labels in the offline event study only.
  aiBulkModel: () => optional("GEMINI_BULK_MODEL", "gemini-3.5-flash-lite"),
  // Paid-tier prices per million tokens (Dec 2026), for the dashboard's cost tracking.
  // Thinking tokens count as output. On the free tier the real cost is $0.
  modelPrices: (): Record<string, { input: number; output: number; cacheRead: number }> => ({
    "gemini-3.8-flash": { input: 0.75, output: 3.75, cacheRead: 0.075 },
    "gemini-4-hydrogen": { input: 1.5, output: 7.5, cacheRead: 0.15 },
    "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, cacheRead: 0.03 },
    "gemini-3.6-flash": { input: 0.75, output: 3.75, cacheRead: 0.075 },
    "gemini-4-neon": { input: 3, output: 15, cacheRead: 0.3 },
    "gemini-4-carbon": { input: 4, output: 20, cacheRead: 0.4 },
  }),

  gmailUser: () => required("GMAIL_USER"),
  gmailAppPassword: () => required("GMAIL_APP_PASSWORD"),
  reportTo: () => optional("REPORT_TO", "squad_1@pg27.mesaschool.co"),
  // Senders (with passing SPF/DKIM/DMARC) whose emails can change the rules. Comma-separated;
  // an entry starting with "@" trusts a whole domain and its subdomains.
  trustedSenders: () =>
    optional("TRUSTED_SENDERS", "squad_1@pg27.mesaschool.co,@mesaschool.co")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  appUrl: () => optional("APP_URL", "").replace(/\/$/, ""),
  // Passcode for the rule-change box on Karthik's dashboard page. Empty = the box is switched off.
  dashboardPasscode: () => optional("DASHBOARD_PASSCODE", ""),

  cronSecret: () => required("CRON_SECRET"),
  pilotStart: () => optional("PILOT_START_DATE", "2026-12-14"),
  pilotEnd: () => optional("PILOT_END_DATE", "2026-12-18"),
  startingCapital: () => Number(optional("STARTING_CAPITAL", "100000")),
  familyCount: () => Number(optional("FAMILY_COUNT", "14")),
  // Set to "true" to score and log signals without placing any orders.
  dryRun: () => optional("DRY_RUN", "false") === "true",
};
