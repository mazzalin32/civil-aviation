import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, acceptDialogs, expectPageOk, login, pickOption, seen, trackPageErrors } from "./helpers";

/**
 * One full story, end to end, creating and then removing its own records — safe to run against
 * the live site. Everything it creates is named "E2E … <run id>" and uses @example.com addresses
 * (reserved: no real mailbox receives the invite/notification emails it triggers).
 *
 *   Admin adds a lawyer → changes their email → opens a matter with them as lead → writes a note
 *   → Superadmin resets that lawyer's password from People → the lawyer signs in and sees the
 *   matter → Admin deletes the matter and the lawyer → the lawyer can no longer sign in.
 */
test.describe.serial("lifecycle: lawyer + matter, across all three roles", () => {
  const RUN = Date.now().toString(36);
  const lawyerName = `E2E Lawyer ${RUN}`;
  const firstEmail = `e2e-${RUN}@example.com`;
  const lawyerEmail = `e2e-${RUN}-moved@example.com`;
  const matterTitle = `E2E Test Matter ${RUN} v Uganda Civil Aviation Authority`;
  const tempPassword = `E2e-Temp-${RUN}-x9Q`;
  let lawyerPassword = `E2e-Real-${RUN}-k4W`;
  let casePath = "";

  async function asAdmin(page: Page) {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
  }

  test("Admin adds a lawyer", async ({ page }) => {
    const errors = trackPageErrors(page);
    await asAdmin(page);
    await page.goto("/users");
    await page.getByRole("button", { name: "Add lawyer" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Add lawyer" });
    await dialog.locator("#lw-name").fill(lawyerName);
    await dialog.locator("#lw-email").fill(firstEmail);
    await dialog.locator("#lw-title").fill("Legal Officer (test)");
    await dialog.getByRole("button", { name: /Add & send invite/ }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("cell", { name: new RegExp(lawyerName) }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Admin changes that lawyer's sign-in email", async ({ page }) => {
    await asAdmin(page);
    await page.goto("/users");
    await page.locator("tbody tr", { hasText: lawyerName }).first().click();
    await page.waitForURL(/\/users\/[^/]+$/);
    await page.getByRole("button", { name: "Change email" }).click();
    const input = page.locator('input[name="email"]');
    await input.fill(lawyerEmail);
    await input.press("Enter");
    await expect(seen(page, lawyerEmail)).toBeVisible();
    await expect(page.getByText(firstEmail).filter({ visible: true })).toHaveCount(0);
  });

  test("Admin opens a matter through the 9-step intake, with the new lawyer as lead", async ({ page }) => {
    const errors = trackPageErrors(page);
    acceptDialogs(page);
    await asAdmin(page);

    // Start clean: an older unsaved draft would otherwise pre-fill the wizard.
    await page.goto("/cases/new");
    await page.getByRole("button", { name: "Discard" }).click();
    await page.waitForURL(/\/cases$/);
    await page.goto("/cases/new");
    await expect(page.getByText("Step 1 of 9")).toBeVisible();

    const next = () => page.getByRole("button", { name: /Continue/ }).click();

    // 1. Matter identification
    await page.locator("#i-title").fill(matterTitle);
    await pickOption(page, page.locator("#i-category"));
    await pickOption(page, page.locator("#i-type"), "Civil");
    await next();
    // 2. CAA position
    await expect(page.getByText("Step 2 of 9")).toBeVisible();
    await page.getByRole("radio", { name: "Plaintiff" }).click();
    await next();
    // 3–5. Service, parties, court — optional
    for (const step of [3, 4, 5]) {
      await expect(page.getByText(`Step ${step} of 9`)).toBeVisible();
      await next();
    }
    // 6. Representation — the new lawyer leads
    await expect(page.getByText("Step 6 of 9")).toBeVisible();
    await pickOption(page, page.locator("#r-status"), "In-house");
    await pickOption(page, page.locator("#r-lead"), lawyerName);
    await next();
    // 7. Stage
    await expect(page.getByText("Step 7 of 9")).toBeVisible();
    await pickOption(page, page.locator("#g-stage"));
    await next();
    // 8. Documents — none
    await expect(page.getByText("Step 8 of 9")).toBeVisible();
    await next();
    // 9. Review & submit
    await expect(page.getByText("Step 9 of 9")).toBeVisible();
    await expect(seen(page, matterTitle)).toBeVisible();
    await page.getByRole("button", { name: /Submit case/ }).click();

    await page.waitForURL(/\/cases\/(?!new)[^/?]+/, { timeout: 60_000 });
    casePath = new URL(page.url()).pathname;
    await expect(page.getByRole("heading", { name: matterTitle })).toBeVisible();
    await expect(seen(page, lawyerName)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Admin writes a note on the matter, and every tab loads", async ({ page }) => {
    const errors = trackPageErrors(page);
    await asAdmin(page);
    await page.goto(`${casePath}?tab=notes`);
    const note = `E2E note ${RUN}`;
    await page.getByPlaceholder("Write a note…").first().fill(note);
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(seen(page, note)).toBeVisible();

    for (const tab of ["timeline", "documents", "hearings", "tasks", "discussion", "activity"]) {
      await expectPageOk(page, `${casePath}?tab=${tab}`);
    }
    await page.goto("/cases");
    await expect(seen(page, matterTitle)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Superadmin sees the lawyer and matter, and resets the lawyer's password", async ({ page }) => {
    const errors = trackPageErrors(page);
    await login(page, ACCOUNTS.superadmin.email, ACCOUNTS.superadmin.password);

    await page.goto("/superadmin/cases");
    await expect(seen(page, matterTitle)).toBeVisible();
    await page.goto("/superadmin/metrics");
    await expect(page.getByText("Matters by stage")).toBeVisible();

    await page.goto("/superadmin/people");
    await expect(seen(page, lawyerEmail)).toBeVisible();
    await page.getByRole("button", { name: `Reset ${lawyerName}'s password` }).click();
    const dialog = page.getByRole("dialog", { name: `Reset ${lawyerName}'s password` });
    await expect(dialog.getByText("Special case only")).toBeVisible();
    await dialog.getByLabel("New password").fill(tempPassword);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Password set/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("The lawyer signs in with the reset password and sees their matter", async ({ page }) => {
    const errors = trackPageErrors(page);
    // Environments that enforce a change after a reset send them through /change-password first.
    lawyerPassword = await login(page, lawyerEmail, tempPassword, lawyerPassword);
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/cases");
    await expect(seen(page, matterTitle)).toBeVisible();
    await expectPageOk(page, `${casePath}?tab=discussion`);
    await expectPageOk(page, "/profile");
    await expect(page.getByText("Sign-in email")).toBeVisible();

    await page.goto("/users");
    await expect(page).toHaveURL(/\/forbidden/);
    expect(errors).toEqual([]);
  });

  test("Admin deletes the matter, then the lawyer", async ({ page }) => {
    acceptDialogs(page);
    await asAdmin(page);

    await page.goto(casePath);
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Delete case" }).click();
    await page.waitForURL(/\/cases$/);
    await expect(page.getByText(matterTitle).filter({ visible: true })).toHaveCount(0);

    await page.goto("/users");
    const row = page.locator("tbody tr", { hasText: lawyerName }).first();
    await row.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Delete user" }).click();
    await expect(page.locator("tbody tr", { hasText: lawyerName })).toHaveCount(0);
  });

  test("The deleted lawyer can no longer sign in", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("Email address").fill(lawyerEmail);
    await page.getByPlaceholder("Password").fill(lawyerPassword);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  });
});
