// Backup scheduler: calls the live site's job endpoints at the same UTC times as .github/workflows/cron.yml.
// For when GitHub's scheduled runs are late or not firing. Every job is safe to run late or twice,
// so running this alongside GitHub does no harm.
// Usage: npx tsx --env-file=.env.local scripts/local-scheduler.ts https://tripwire-blue.vercel.app
// Needs the Mac awake. Logs job name, time and HTTP status only (never the secret).

const base = (process.argv[2] || process.env.APP_URL || "").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
if (!base.startsWith("https://") || !secret) {
  console.error("Usage: tsx --env-file=.env.local scripts/local-scheduler.ts https://<live-site>  (CRON_SECRET must be set)");
  process.exit(1);
}

/** Jobs due at this UTC minute, mirroring cron.yml. */
function due(d: Date): string[] {
  const h = d.getUTCHours(), m = d.getUTCMinutes(), wd = d.getUTCDay();
  const weekday = wd >= 1 && wd <= 5;
  const at = (hh: number, mm: number) => h === hh && m === mm;
  const jobs: string[] = [];
  if (m === 5) jobs.push("inbox_check"); // hourly, every day
  if (!weekday) return jobs;
  if (at(12, 0)) jobs.push("daily_prep");
  if (at(12, 30)) jobs.push("premarket_scan");
  if (at(13, 30) || at(14, 0)) jobs.push("daily_report");
  if (at(14, 45)) jobs.push("open_entries");
  if (h >= 15 && h <= 20 && m % 15 === 0) jobs.push("intraday_cycle");
  if (at(20, 15)) jobs.push("forced_exits");
  if (at(21, 30)) jobs.push("eod_reconcile");
  if (at(21, 45)) jobs.push("daily_review");
  return jobs;
}

const ist = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

async function run(job: string) {
  const started = new Date();
  try {
    const res = await fetch(`${base}/api/jobs/${job}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(320_000),
    });
    const body = (await res.text()).replace(/\s+/g, " ").slice(0, 160);
    console.log(`${ist(started)} IST  ${job.padEnd(15)} ${res.status}  ${body}`);
  } catch (e) {
    console.log(`${ist(started)} IST  ${job.padEnd(15)} FAILED  ${(e as Error).message.slice(0, 120)}`);
  }
}

let lastMinute = "";
console.log(`Backup scheduler started ${ist(new Date())} IST, calling ${base}`);
setInterval(() => {
  const now = new Date();
  const key = now.toISOString().slice(0, 16);
  if (key === lastMinute) return;
  lastMinute = key;
  for (const job of due(now)) void run(job);
}, 15_000);
