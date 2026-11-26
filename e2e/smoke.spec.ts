import { expect, test } from "@playwright/test";
import { ACCOUNTS, IS_LOCAL, expectPageOk, login, trackPageErrors } from "./helpers";

const SHARED_PAGES = ["/dashboard", "/my-day", "/cases", "/contracts", "/calendar", "/tasks", "/documents", "/law-firms", "/links", "/chat", "/reports", "/profile"];

const ADMIN_PAGES = [
  ...SHARED_PAGES,
  "/cases/new",
  "/contracts/new",
  "/closure-requests",
  "/users",
  "/users/import",
  "/settings",
  "/settings/categories",
  "/settings/matter-types",
  "/settings/deadline-rules",
  "/settings/forums",
  "/settings/outcomes",
  "/settings/types",
  "/settings/reminders",
  "/settings/security",
];

const SUPERADMIN_PAGES = ["/superadmin", "/superadmin/people", "/superadmin/cases", "/superadmin/metrics", "/superadmin/new", "/profile"];

const CASE_TABS = ["timeline", "documents", "hearings", "tasks", "discussion", "notes", "activity"];

test.describe("sign-in", () => {
  test("signed-out visitors are sent to /login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("a wrong password is rejected with the generic message", async ({ page }) => {
    // An address that doesn't exist, so no real account's lockout counter moves.
    await page.goto("/login");
    await page.getByPlaceholder("Email address").fill(`nobody-${Date.now()}@example.com`);
    await page.getByPlaceholder("Password").fill("definitely-wrong-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
    await expect(page.getByText("temporarily unavailable")).toHaveCount(0);
  });

  test("forgot-password page renders", async ({ page }) => {
    await expectPageOk(page, "/forgot-password");
  });

  test("Admin signs in and lands on the dashboard", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("Active Legal Matters")).toBeVisible();
  });

  test("Superadmin signs in and lands on Organisations", async ({ page }) => {
    await login(page, ACCOUNTS.superadmin.email, ACCOUNTS.superadmin.password);
    await expect(page).toHaveURL(/\/superadmin/);
  });
});

test.describe("every page loads — Admin", () => {
  test("all Admin pages", async ({ page }) => {
    const errors = trackPageErrors(page);
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    for (const path of ADMIN_PAGES) await expectPageOk(page, path);
    expect(errors, "uncaught page errors").toEqual([]);
  });

  test("a case page and every one of its tabs", async ({ page }) => {
    const errors = trackPageErrors(page);
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await page.goto("/cases");
    await page.locator("tbody tr").first().click();
    await page.waitForURL(/\/cases\/[^/?]+/);
    const casePath = new URL(page.url()).pathname;
    for (const tab of CASE_TABS) await expectPageOk(page, `${casePath}?tab=${tab}`);
    expect(errors, "uncaught page errors").toEqual([]);
  });

  test("a contract page and a user page", async ({ page }) => {
    const errors = trackPageErrors(page);
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await page.goto("/contracts");
    await page.locator("tbody tr").first().click();
    await page.waitForURL(/\/contracts\/[^/?]+/);
    await expectPageOk(page, new URL(page.url()).pathname);

    await page.goto("/users");
    await page.locator("tbody tr").first().click();
    await page.waitForURL(/\/users\/[^/?]+/);
    await expectPageOk(page, new URL(page.url()).pathname);
    expect(errors, "uncaught page errors").toEqual([]);
  });
});

test.describe("every page loads — Lawyer", () => {
  // Seeded lawyers have a known password only locally; on live the lifecycle spec covers the
  // lawyer's view with a throwaway account it creates.
  test.skip(!IS_LOCAL, "seeded lawyer password unknown outside local");

  test("all Lawyer pages, and Admin-only pages are refused", async ({ page }) => {
    const errors = trackPageErrors(page);
    await login(page, ACCOUNTS.lawyer.email, ACCOUNTS.lawyer.password);
    for (const path of SHARED_PAGES) await expectPageOk(page, path);
    for (const path of ["/users", "/settings", "/cases/new", "/superadmin"]) {
      await page.goto(path);
      await expect(page, `${path} should be refused`).toHaveURL(/\/forbidden/);
    }
    expect(errors, "uncaught page errors").toEqual([]);
  });
});

test.describe("every page loads — Superadmin", () => {
  test("all Superadmin pages, and the org page", async ({ page }) => {
    const errors = trackPageErrors(page);
    await login(page, ACCOUNTS.superadmin.email, ACCOUNTS.superadmin.password);
    for (const path of SUPERADMIN_PAGES) await expectPageOk(page, path);

    await page.goto("/superadmin");
    await page.getByText("Uganda Civil Aviation Authority").first().click();
    await page.waitForURL(/\/superadmin\/[^/]+$/);
    await expectPageOk(page, new URL(page.url()).pathname);

    await expect(page.locator("nav").getByText("People")).toBeVisible();
    await expect(page.locator("nav").getByText("Cases")).toBeVisible();
    await expect(page.locator("nav").getByText("Metrics")).toBeVisible();
    expect(errors, "uncaught page errors").toEqual([]);
  });

  test("Superadmin is kept out of org pages it shouldn't manage", async ({ page }) => {
    await login(page, ACCOUNTS.superadmin.email, ACCOUNTS.superadmin.password);
    await page.goto("/users");
    await expect(page).toHaveURL(/\/forbidden/);
  });

  test("Admin is kept out of /superadmin", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await page.goto("/superadmin");
    await expect(page).toHaveURL(/\/forbidden/);
  });
});

test.describe("calendar subscription", () => {
  test("the .ics feed works for a calendar app with no session cookie", async ({ page, request }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await page.goto("/calendar");
    await page.getByRole("button", { name: /Subscribe/ }).click();
    const feedText = page.getByText(/\/api\/calendar\/feed\.ics\?token=/).first();
    await expect(feedText).toBeVisible();
    const feedPath = (await feedText.textContent())!.match(/\/api\/calendar\/feed\.ics\?token=[\w-]+/)![0];

    // `request` is its own context: no browser cookies, exactly like Google Calendar polling it.
    const res = await request.get(feedPath, { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("X-WR-CALNAME:CAA Legal");

    const bad = await request.get("/api/calendar/feed.ics?token=not-a-real-token", { maxRedirects: 0 });
    expect(bad.status()).toBe(401);
  });
});

test.describe("background jobs", () => {
  test("the jobs tick runs with the scheduler's secret and refuses everyone else", async ({ request }) => {
    // 401 when the secret is configured; 503 (endpoint switched off) where it isn't yet. Never 200.
    const anon = await request.post("/api/jobs/tick", { maxRedirects: 0 });
    expect([401, 503]).toContain(anon.status());
    const wrong = await request.post("/api/jobs/tick", { headers: { authorization: "Bearer not-the-secret" }, maxRedirects: 0 });
    expect([401, 503]).toContain(wrong.status());

    // Only when the secret is handed to the test run (it is never in the repo).
    const secret = process.env.E2E_CRON_SECRET;
    test.skip(!secret, "set E2E_CRON_SECRET to also run a real tick");
    const ok = await request.post("/api/jobs/tick", { headers: { authorization: `Bearer ${secret}` }, maxRedirects: 0, timeout: 90_000 });
    expect(ok.status()).toBe(200);
    expect((await ok.json()).ok).toBe(true);
  });
});
