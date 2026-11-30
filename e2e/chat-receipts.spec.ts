import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, addLawyer, cleanupE2E, createMinimalCase, login, resetPassword, signInAs } from "./helpers";

/**
 * Chat step 2b, with two separate browsers: the ticks on your own message (✓ sent → ✓✓ delivered → blue ✓✓
 * read) and "Message info", and the "is typing…" line. Delivery is driven the way a real screen does it —
 * by asking the sync endpoint as the lawyer, WITHOUT opening the chat — so "delivered" is proven separately
 * from "read". Creates its own lawyer and case ("E2E …") and removes them afterwards.
 */

test.describe.serial("chat receipts and typing", () => {
  test.describe.configure({ timeout: 300_000 });

  const RUN = Date.now().toString(36);
  const lawyer = { name: `E2E Lawyer ${RUN} Ticks`, email: `e2e-${RUN}-ticks@example.com`, temp: `E2e-Temp-${RUN}-T1a`, password: `E2e-Real-${RUN}-T2b` };
  const title = `E2E Test Matter ${RUN} Ticks`;
  let casePath = "";
  const WAIT = { timeout: 30_000 };

  const composer = (p: Page) => p.getByPlaceholder(/Write a message/);
  const bubble = (p: Page, text: string) => p.locator('[id^="msg-"]').filter({ hasText: text }).first();
  const ticks = (p: Page, text: string) => bubble(p, text).getByTestId("ticks");
  async function openThread(p: Page) {
    await p.goto(`${casePath}?tab=discussion`);
    await expect(composer(p)).toBeVisible();
    await p.waitForLoadState("networkidle");
  }

  test("setup: a lawyer and a case", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await addLawyer(page, lawyer);
    await login(page, ACCOUNTS.superadmin.email, ACCOUNTS.superadmin.password);
    await resetPassword(page, lawyer);
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    casePath = await createMinimalCase(page, title, lawyer.name);
  });

  test("ticks go sent → delivered → read as the lawyer's screen receives and then opens the chat; Message info lists who", async ({ browser, baseURL }) => {
    const admin = await (await browser.newContext({ baseURL })).newPage();
    const lw = await (await browser.newContext({ baseURL })).newPage();
    try {
      await login(admin, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      await signInAs(lw, lawyer);
      await openThread(admin);

      const msg = `E2E ticks ${RUN}`;
      await composer(admin).fill(msg);
      await admin.getByRole("button", { name: "Send", exact: true }).click();
      await expect(bubble(admin, msg)).toBeVisible();
      await expect(ticks(admin, msg)).toHaveAttribute("data-status", "sent"); // nobody else has it yet

      // The lawyer's screen *receives* the thread (a poll) without opening it → delivered, not read.
      const sync = await lw.request.get(`/api${casePath}/chat/sync`);
      expect(sync.status()).toBe(200);
      const presence = (await sync.json()) as { receipts: unknown[]; typing: unknown[] };
      expect(Array.isArray(presence.receipts) && Array.isArray(presence.typing)).toBe(true);
      await expect(ticks(admin, msg)).toHaveAttribute("data-status", "delivered", WAIT);

      // Message info while it is only delivered: the lawyer is under "Delivered to".
      await bubble(admin, msg).hover();
      await bubble(admin, msg).getByTitle("Message info").click();
      const info = admin.getByRole("dialog", { name: "Message info" });
      await expect(info.getByText("Delivered to")).toBeVisible();
      await expect(info.getByText(lawyer.name)).toBeVisible();
      await expect(info.getByText("Read by")).toHaveCount(0);
      await admin.keyboard.press("Escape");

      // The lawyer opens the chat → read (blue ticks), live on the Admin's open screen.
      await openThread(lw);
      await expect(bubble(lw, msg)).toBeVisible();
      await expect(ticks(admin, msg)).toHaveAttribute("data-status", "read", WAIT);
      await bubble(admin, msg).hover();
      await bubble(admin, msg).getByTitle("Message info").click();
      await expect(admin.getByRole("dialog", { name: "Message info" }).getByText("Read by")).toBeVisible();
      await admin.keyboard.press("Escape");

      // The lawyer's own view of the Admin's message carries no ticks (they are only on what you sent).
      await expect(lw.getByTestId("ticks")).toHaveCount(0);

      // A newer message is only "sent" again until the lawyer receives it — ticks are per message.
      const second = `E2E ticks again ${RUN}`;
      await composer(admin).fill(second);
      await admin.getByRole("button", { name: "Send", exact: true }).click();
      await expect(bubble(admin, second)).toBeVisible();
      await expect(ticks(admin, msg)).toHaveAttribute("data-status", "read");
      await expect(ticks(admin, second)).toHaveAttribute("data-status", "read", WAIT); // lawyer has the chat open: received and read within a poll or two
    } finally {
      await admin.context().close();
      await lw.context().close();
    }
  });

  test("'is typing…' shows on the other screen while you type, and goes when you send", async ({ browser, baseURL }) => {
    const admin = await (await browser.newContext({ baseURL })).newPage();
    const lw = await (await browser.newContext({ baseURL })).newPage();
    try {
      await login(admin, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      await signInAs(lw, lawyer);
      await openThread(admin);
      await openThread(lw);

      await expect(admin.getByTestId("typing")).toHaveText(""); // quiet by default
      await composer(lw).fill("E2E drafting a reply");
      await expect(admin.getByTestId("typing")).toContainText(`${lawyer.name} is typing`, WAIT);
      // You never see yourself typing.
      await expect(lw.getByTestId("typing")).toHaveText("");

      const sent = `E2E sent after typing ${RUN}`;
      await composer(lw).fill(sent);
      await lw.getByRole("button", { name: "Send", exact: true }).click();
      await expect(bubble(admin, sent)).toBeVisible(WAIT);
      await expect(admin.getByTestId("typing")).toHaveText("", WAIT);

      // Stopping without sending fades out on its own (the indicator is only good for a few seconds).
      await lw.waitForTimeout(3500); // typing is reported at most every 3s
      await composer(lw).fill("E2E started but never sent");
      await expect(admin.getByTestId("typing")).toContainText("is typing", WAIT);
      await expect(admin.getByTestId("typing")).toHaveText("", { timeout: 40_000 });
    } finally {
      await admin.context().close();
      await lw.context().close();
    }
  });

  test("the department channel answers with receipts and typing too (read-only check)", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    const res = await page.request.get("/api/chat/department/sync?since=2099-01-01T00:00:00.000Z");
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { receipts: { userId: string; name: string }[]; typing: unknown[] };
    expect(Array.isArray(body.receipts)).toBe(true);
    expect(body.typing).toEqual([]);
    expect(body.receipts.every((r) => typeof r.userId === "string" && typeof r.name === "string")).toBe(true);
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
