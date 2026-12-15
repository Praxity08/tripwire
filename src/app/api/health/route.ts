import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Public, read-only: last run of each job. No secrets or account data. */
export async function GET() {
  try {
    const rows = await sql`SELECT DISTINCT ON (job) job, status, started_at, finished_at FROM job_runs ORDER BY job, started_at DESC`;
    return Response.json({ ok: true, jobs: rows });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message.slice(0, 100) }, { status: 500 });
  }
}
