import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { runDueJobs } from "@/lib/jobs/run";

// One pass of the job runner (reminders, morning digest, unread-chat emails), triggered from
// outside. On Vercel there's no long-running server for pg-boss to live in — every function
// freezes between requests, so its once-a-minute tick kept losing the database connection and
// reminders silently didn't go out. There, JOBS_ENABLED=false and this endpoint is called by:
//   • .github/workflows/jobs-tick.yml — every 5 minutes (GitHub Actions; free for this repo)
//   • vercel.json's daily cron — a floor, in case the scheduled workflow is ever paused
// Calling it more often, or twice at once, is safe: every send is deduplicated (ReminderLog /
// emailedAt). Self-hosted (Docker) keeps the in-process runner and doesn't need this.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

function authorized(request: NextRequest) {
  const secret = env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function tick(request: NextRequest) {
  if (!env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await runDueJobs();
  return NextResponse.json({ ok: true, ran: result });
}

// Vercel Cron sends GET (with `Authorization: Bearer $CRON_SECRET`); the workflow sends POST.
export const GET = tick;
export const POST = tick;
