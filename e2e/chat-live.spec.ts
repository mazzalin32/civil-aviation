import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, acceptDialogs, addLawyer, cleanupE2E, createMinimalCase, login, resetPassword, signInAs } from "./helpers";

/**
 * Live chat, proven the way it matters: two separate browsers, and what one does shows up on the other
 * WITHOUT a reload. (Live updates used to live in one server process's memory; on Vercel, where several
 * instances serve different people, they mostly never arrived. Now each screen asks "what changed since…"
 * every few seconds — see src/lib/chat/sync.ts.)
 *
 * Creates its own lawyer and case ("E2E …", @example.com) and removes them afterwards.
 */

const WAIT = { timeout: 30_000 }; // a few polls (3s thread / 8s bell) with generous slack for a slow live site

test.describe.serial("live chat: changes reach other people's screens without a reload", () => {
  // Two browsers, forced-password-change sign-ins and several waits for a poll add up on the live site.
  test.describe.configure({ timeout: 300_000 });

  const RUN = Date.now().toString(36);
  const lawyer = { name: `E2E Lawyer ${RUN} Live`, email: `e2e-${RUN}-live@example.com`, temp: `E2e-Temp-${RUN}-Z1a`, password: `E2e-Real-${RUN}-Z2b` };
  const title = `E2E Test Matter ${RUN} Live Chat`;
  let casePath = "";

  const composer = (page: Page) => page.getByPlaceholder(/Write a message/);
  const bubble = (page: Page, text: string) => page.locator('[id^="msg-"]').filter({ hasText: text }).first();
  async function post(page: Page, text: string) {
    await composer(page).fill(text);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(bubble(page, text)).toBeVisible();
  }

  test("setup: a lawyer and a case", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await addLawyer(page, lawyer);
    await login(page, ACCOUNTS.superadmin.email, ACCOUNTS.superadmin.password);
    await resetPassword(page, lawyer);
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    casePath = await createMinimalCase(page, title, lawyer.name);
  });

  test("a post, an edit, a pin and a delete on one screen reach another without a reload", async ({ browser, baseURL }) => {
    const a = await (await browser.newContext({ baseURL })).newPage();
    const b = await (await browser.newContext({ baseURL })).newPage();
    acceptDialogs(a);
    const streams: string[] = [];
    b.on("request", (r) => {
      if (/\/stream(\?|$)/.test(r.url())) streams.push(r.url());
    });
    try {
      await login(a, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      await login(b, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      for (const p of [a, b]) {
        await p.goto(`${casePath}?tab=discussion`);
        await expect(composer(p)).toBeVisible();
      }
      await b.waitForLoadState("networkidle");
      // From here on `b` is never reloaded or navigated.

      const first = `E2E live message ${RUN}`;
      await post(a, first);
      await expect(bubble(b, first)).toBeVisible(WAIT);

      // Edit
      const edited = `${first} (edited)`;
      await bubble(a, first).hover();
      await bubble(a, first).getByTitle("Edit message").click();
      await a.getByRole("textbox", { name: "Edit message" }).fill(edited);
      await a.getByRole("button", { name: "Save", exact: true }).click();
      await expect(bubble(b, edited)).toBeVisible(WAIT);

      // Pin
      await bubble(a, edited).hover();
      await bubble(a, edited).getByTitle("Pin", { exact: true }).click();
      await expect(b.getByText(/Pinned \(1\)/)).toBeVisible(WAIT);

      // Delete
      await bubble(a, edited).hover();
      await bubble(a, edited).getByTitle("Delete message").click();
      await a.getByRole("dialog", { name: "Delete message" }).getByRole("button", { name: "Delete for everyone" }).click();
      await expect(b.getByText(edited)).toHaveCount(0, WAIT);
      await expect(b.getByText(/Pinned \(1\)/)).toHaveCount(0);

      // And in the other direction, so it isn't one tab's quirk.
      const reply = `E2E live reply ${RUN}`;
      await post(b, reply);
      await expect(bubble(a, reply)).toBeVisible(WAIT);

      expect(streams, "no held-open stream connections any more").toEqual([]);
    } finally {
      await a.context().close();
      await b.context().close();
    }
  });

  test("another person's bell and open chat update live, with no reload", async ({ browser, baseURL }) => {
    const admin = await (await browser.newContext({ baseURL })).newPage();
    const lw = await (await browser.newContext({ baseURL })).newPage();
    try {
      await login(admin, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      await signInAs(lw, lawyer);
      await lw.goto("/dashboard");
      await lw.waitForLoadState("networkidle");

      // The lawyer is on an unrelated page; the Admin posts in their case. A toast appears on the lawyer's screen
      // (it names the case — an earlier unread message in the same case folds into "N new messages in …").
      await admin.goto(`${casePath}?tab=discussion`);
      await post(admin, `E2E bell message ${RUN}`);
      await expect(lw.locator('[aria-live="polite"]').getByText(new RegExp(`New message: .*E2E Test Matter ${RUN}`))).toBeVisible(WAIT);

      // The lawyer opens the case chat; a later message from the Admin lands in it live.
      await lw.goto(`${casePath}?tab=discussion`);
      await expect(composer(lw)).toBeVisible();
      await lw.waitForLoadState("networkidle");
      const later = `E2E later message ${RUN}`;
      await post(admin, later);
      await expect(bubble(lw, later)).toBeVisible(WAIT);
    } finally {
      await admin.context().close();
      await lw.context().close();
    }
  });

  test("the department channel is live too", async ({ browser, baseURL }) => {
    // Department posts can't be removed (soft delete only), so this only reads: it proves the endpoint answers
    // for staff and is closed to everyone else, without writing anything into the organisation's real channel.
    const page = await (await browser.newContext({ baseURL })).newPage();
    try {
      await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      const ok = await page.request.get("/api/chat/department/sync?since=2099-01-01T00:00:00.000Z");
      expect(ok.status()).toBe(200);
      expect((await ok.json()).messages).toEqual([]);
      const live = await page.request.get("/api/live");
      expect(live.status()).toBe(200);
      expect(typeof (await live.json()).unreadCount).toBe("number");

      // Signed out: the proxy sends browsers to /login (a redirect) and the routes themselves answer 401 — never data.
      const anon = await page.context().browser()!.newContext({ baseURL });
      for (const url of ["/api/chat/department/sync", "/api/live", `/api${casePath}/chat/sync`]) {
        const res = await anon.request.get(url, { maxRedirects: 0 });
        expect([301, 302, 303, 307, 308, 401], url).toContain(res.status());
      }
      await anon.close();
    } finally {
      await page.context().close();
    }
  });

  test.afterAll(async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    try {
      await cleanupE2E(await context.newPage(), ACCOUNTS.admin);
    } finally {
      await context.close();
    }
  });
});
