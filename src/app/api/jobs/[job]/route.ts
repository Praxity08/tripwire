import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { JOB_NAMES, runJob } from "@/lib/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${env.cronSecret()}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(request: Request, ctx: { params: Promise<{ job: string }> }) {
  if (!authorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { job } = await ctx.params;
  if (!JOB_NAMES.includes(job)) return Response.json({ error: "unknown job", jobs: JOB_NAMES }, { status: 404 });
  const out = await runJob(job);
  return Response.json(out, { status: out.status === "error" ? 500 : 200 });
}

export const GET = handle;
export const POST = handle;
