// Vercel runs this instead of `npm run build` (it prefers a "vercel-build" script).
//
// Production deploys apply pending migrations before building. Without this, code that expects
// a new column ships while the database doesn't have it yet — exactly the 2026-11-25 outage, where
// every sign-in failed on a missing `User.welcomeDismissedAt` until someone migrated by hand.
//
// Preview deploys deliberately skip it: they share the production DATABASE_URL, so an unmerged
// branch must never be able to migrate the real database.
import { execSync } from "node:child_process";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

run("npx prisma generate");

if (process.env.VERCEL_ENV === "production") {
  console.log("vercel-build: production deploy — applying pending migrations");
  run("npx prisma migrate deploy");
} else {
  console.log(`vercel-build: ${process.env.VERCEL_ENV ?? "unknown"} deploy — skipping migrations`);
}

run("npx next build");
