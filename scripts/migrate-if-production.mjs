// Runs as part of `npm run build`. On a Vercel *production* deploy it applies pending migrations
// before `next build`. Without this, code that expects a new column ships while the database
// doesn't have it yet — exactly the 2026-11-25 outage, where every sign-in failed on a missing
// `User.welcomeDismissedAt` until someone migrated by hand.
//
// Everything else skips: preview deploys share the production DATABASE_URL, so an unmerged branch
// must never migrate the real database, and local builds use `npm run db:migrate` as usual.
//
// (This is deliberately a separate step and not a wrapper around `next build`: calling
// `next build` from a child process on Vercel broke next/font/google resolution.)
import { execSync } from "node:child_process";

if (process.env.VERCEL_ENV === "production") {
  console.log("build: production deploy — applying pending migrations");
  execSync("prisma migrate deploy", { stdio: "inherit" });
} else {
  console.log(`build: ${process.env.VERCEL_ENV ?? "local"} build — skipping migrations`);
}
