import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, addLawyer, cleanupE2E, createMinimalCase, login, pickOption, resetPassword, signInAs } from "./helpers";

/**
 * Chat step 2a, used the way people use it — two separate browsers (the Admin and a lawyer on the case):
 * reactions (quick row, full picker, toggling, live on the other screen), star (private), delete for me
 * vs for everyone (placeholder; the words never reach the lawyer's browser; an Admin can still read the
 * original), forward into another case (labelled; and refused out of a Highly Confidential case), and the
 * emoji button in the composer. Creates its own lawyer and two cases ("E2E …") and removes them afterwards.
 */

test.describe.serial("chat features: reactions, star, delete, forward, emoji", () => {
  test.describe.configure({ timeout: 300_000 });

  const RUN = Date.now().toString(36);
  const lawyer = { name: `E2E Lawyer ${RUN} Chat`, email: `e2e-${RUN}-chat@example.com`, temp: `E2e-Temp-${RUN}-C1a`, password: `E2e-Real-${RUN}-C2b` };
  const titleA = `E2E Test Matter ${RUN} Chat A`;
  const titleB = `E2E Test Matter ${RUN} Chat B`;
  let pathA = "";
  let pathB = "";
  const WAIT = { timeout: 30_000 };

  const composer = (p: Page) => p.getByPlaceholder(/Write a message/);
  const bubble = (p: Page, text: string) => p.locator('[id^="msg-"]').filter({ hasText: text }).first();
  async function post(p: Page, text: string) {
    await composer(p).fill(text);
    await p.getByRole("button", { name: "Send", exact: true }).click();
    await expect(bubble(p, text)).toBeVisible();
  }
  async function openThread(p: Page, path: string) {
    await p.goto(`${path}?tab=discussion`);
    await expect(composer(p)).toBeVisible();
    await p.waitForLoadState("networkidle");
  }
  async function react(p: Page, text: string, emoji: string) {
    const b = bubble(p, text);
    await b.hover();
    await b.getByTitle("React", { exact: true }).click();
    await p.getByRole("dialog", { name: "Choose a reaction" }).getByRole("button", { name: `React ${emoji}` }).click();
  }
  const chip = (p: Page, text: string, emoji: string) => bubble(p, text).getByTestId("reactions").getByRole("button", { name: new RegExp(`^${emoji} \\d`) });

  test("setup: a lawyer and two cases", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await addLawyer(page, lawyer);
    await login(page, ACCOUNTS.superadmin.email, ACCOUNTS.superadmin.password);
    await resetPassword(page, lawyer);
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    pathA = await createMinimalCase(page, titleA, lawyer.name);
    pathB = await createMinimalCase(page, titleB, lawyer.name);
  });

  test("reactions: quick row, full picker, toggling — and they appear on the other person's screen without a reload", async ({ browser, baseURL }) => {
    const admin = await (await browser.newContext({ baseURL })).newPage();
    const lw = await (await browser.newContext({ baseURL })).newPage();
    try {
      await login(admin, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      await signInAs(lw, lawyer);
      await openThread(admin, pathA);
      const msg = `E2E reactions ${RUN}`;
      await post(admin, msg);
      await openThread(lw, pathA);
      await expect(bubble(lw, msg)).toBeVisible();

      // Quick reaction by the Admin → shows at once for them, and on the lawyer's open screen with no reload.
      await react(admin, msg, "👍");
      await expect(chip(admin, msg, "👍")).toHaveAttribute("aria-pressed", "true");
      await expect(chip(lw, msg, "👍")).toBeVisible(WAIT);
      await expect(chip(lw, msg, "👍")).toHaveAttribute("aria-pressed", "false"); // someone else's, not the lawyer's own

      // The lawyer joins in with the same emoji (count becomes 2) …
      await chip(lw, msg, "👍").click();
      await expect(chip(lw, msg, "👍")).toContainText("2");
      await expect(chip(admin, msg, "👍")).toContainText("2", WAIT);

      // … and one from the full picker, found by searching.
      const b = bubble(lw, msg);
      await b.hover();
      await b.getByTitle("React", { exact: true }).click();
      await lw.getByRole("dialog", { name: "Choose a reaction" }).getByRole("button", { name: "More emoji" }).click();
      const picker = lw.getByRole("dialog", { name: "Emoji picker" });
      await picker.getByLabel("Search emoji").fill("green heart");
      await picker.getByRole("button", { name: "💚" }).click();
      await expect(chip(lw, msg, "💚")).toBeVisible();
      await expect(chip(admin, msg, "💚")).toBeVisible(WAIT);

      // Taking a reaction back removes it everywhere.
      await chip(lw, msg, "💚").click();
      await expect(chip(lw, msg, "💚")).toHaveCount(0);
      await expect(chip(admin, msg, "💚")).toHaveCount(0, WAIT);
      await expect(chip(admin, msg, "👍")).toContainText("2");
    } finally {
      await admin.context().close();
      await lw.context().close();
    }
  });

  test("star is private to the person who starred; it survives a reload", async ({ browser, baseURL }) => {
    const admin = await (await browser.newContext({ baseURL })).newPage();
    const lw = await (await browser.newContext({ baseURL })).newPage();
    try {
      await login(admin, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      await signInAs(lw, lawyer);
      await openThread(admin, pathA);
      const msg = `E2E star ${RUN}`;
      await post(admin, msg);
      await openThread(lw, pathA);
      await expect(bubble(lw, msg)).toBeVisible();

      await bubble(admin, msg).hover();
      await bubble(admin, msg).getByTitle("Star message").click();
      await expect(admin.getByRole("button", { name: /Starred \(1\)/ })).toBeVisible();
      await admin.getByRole("button", { name: /Starred \(1\)/ }).click();
      await expect(admin.getByTestId("starred-drawer").getByText(msg)).toBeVisible();

      await openThread(admin, pathA); // a fresh load still has it
      await expect(admin.getByRole("button", { name: /Starred \(1\)/ })).toBeVisible();

      await lw.waitForTimeout(4000); // let a poll or two pass: the lawyer's own view must stay unstarred
      await expect(lw.getByRole("button", { name: /^Starred$/ })).toBeVisible();
      await expect(lw.getByRole("button", { name: /Starred \(/ })).toHaveCount(0);

      await openThread(admin, pathA);
      await admin.getByRole("button", { name: /Starred \(1\)/ }).click();
      await admin.getByTestId("starred-drawer").getByTitle("Unstar").click();
      await expect(admin.getByRole("button", { name: /^Starred$/ })).toBeVisible();
    } finally {
      await admin.context().close();
      await lw.context().close();
    }
  });

  test("delete for me hides it from you only; delete for everyone leaves a placeholder and the words never reach the lawyer's browser", async ({ browser, baseURL }) => {
    const admin = await (await browser.newContext({ baseURL })).newPage();
    const lw = await (await browser.newContext({ baseURL })).newPage();
    try {
      await login(admin, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
      await signInAs(lw, lawyer);
      await openThread(admin, pathA);
      const mine = `E2E delete-for-me ${RUN}`;
      const everyone = `E2E delete-for-everyone ${RUN}`;
      await post(admin, mine);
      await post(admin, everyone);
      await openThread(lw, pathA);
      await expect(bubble(lw, mine)).toBeVisible();
      await expect(bubble(lw, everyone)).toBeVisible();

      // Lawyer: "Delete for me" on the first message → gone for them, still there for the Admin.
      await bubble(lw, mine).hover();
      await bubble(lw, mine).getByTitle("Delete message").click();
      const dialog = lw.getByRole("dialog", { name: "Delete message" });
      await expect(dialog.getByRole("button", { name: "Delete for everyone" })).toHaveCount(0); // not theirs to delete for everyone
      await dialog.getByRole("button", { name: "Delete for me" }).click();
      await expect(lw.getByText(mine)).toHaveCount(0);
      await lw.reload();
      await expect(composer(lw)).toBeVisible();
      await expect(lw.getByText(mine)).toHaveCount(0); // it stays hidden after a reload
      await expect(bubble(admin, mine)).toBeVisible();

      // Admin: "Delete for everyone" on the second → a placeholder on the lawyer's open screen, live.
      await openThread(lw, pathA);
      await bubble(admin, everyone).hover();
      await bubble(admin, everyone).getByTitle("Delete message").click();
      await admin.getByRole("dialog", { name: "Delete message" }).getByRole("button", { name: "Delete for everyone" }).click();
      await expect(lw.getByTestId("deleted-message").first()).toBeVisible(WAIT);
      await expect(lw.getByText(everyone)).toHaveCount(0);

      // The deleted words are not in what the lawyer's browser receives — even asking the sync endpoint directly.
      const sync = await lw.request.get(`/api${pathA}/chat/sync`);
      const body = (await sync.json()) as { messages: { body: string; deletedAt: string | null }[] };
      const gone = body.messages.filter((m) => m.deletedAt);
      expect(gone.length).toBeGreaterThan(0);
      expect(JSON.stringify(body)).not.toContain(everyone);

      // The Admin still has the original behind "Show original".
      await admin.reload();
      await expect(composer(admin)).toBeVisible();
      await expect(admin.getByText(everyone)).toHaveCount(0);
      await admin.getByTestId("deleted-message").first().getByRole("button", { name: "Show original" }).click();
      await expect(admin.getByText(everyone)).toBeVisible();
    } finally {
      await admin.context().close();
      await lw.context().close();
    }
  });

  test("forward: into another case, labelled with where it came from; and not at all out of a Highly Confidential case", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await openThread(page, pathA);
    const msg = `E2E forward ${RUN}`;
    await post(page, msg);

    await bubble(page, msg).hover();
    await bubble(page, msg).getByTitle("Forward").click();
    const dialog = page.getByRole("dialog", { name: "Forward message" });
    await dialog.getByLabel("Search chats").fill(titleB);
    await expect(dialog.getByText(titleA)).toHaveCount(0); // never offered its own chat back
    await dialog.getByRole("checkbox", { name: new RegExp(titleB) }).click();
    await dialog.getByRole("button", { name: "Forward", exact: true }).click();
    await expect(page.getByText(/Forwarded to UCAA\//)).toBeVisible();

    await openThread(page, pathB);
    await expect(bubble(page, msg)).toContainText("Forwarded from UCAA/");

    // Make B Highly Confidential: its messages can no longer be forwarded.
    await page.goto(pathB);
    await page.getByRole("button", { name: "Edit details" }).click();
    const panel = page.getByRole("dialog", { name: "Edit case details" });
    await pickOption(page, panel.locator("#ed-conf"), "Highly confidential");
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(panel).toBeHidden();
    await openThread(page, pathB);
    await bubble(page, msg).hover();
    await expect(bubble(page, msg).getByTitle("Forward")).toHaveCount(0);
  });

  test("the emoji button in the composer inserts at the cursor", async ({ page }) => {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await openThread(page, pathA);
    await composer(page).fill("Well done");
    await page.getByRole("button", { name: "Insert emoji" }).click();
    const picker = page.getByRole("dialog", { name: "Emoji picker" });
    await picker.getByLabel("Search emoji").fill("party");
    await picker.getByRole("button", { name: "🎉" }).click();
    await expect(composer(page)).toHaveValue("Well done🎉");
    const text = `E2E emoji ${RUN}`;
    await composer(page).fill(`${text} 🎉`);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(bubble(page, text)).toContainText("🎉");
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
