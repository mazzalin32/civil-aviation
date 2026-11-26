import { test } from "@playwright/test";
import { ACCOUNTS, cleanupE2E } from "./helpers";

// One-off: `E2E_CLEANUP=1 npx playwright test e2e/zz-cleanup.spec.ts` removes leftover E2E records.
test("remove leftover E2E records", async ({ page }) => {
  test.skip(!process.env.E2E_CLEANUP, "only runs on request");
  await cleanupE2E(page, ACCOUNTS.admin);
});
