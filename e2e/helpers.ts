import { expect, type Locator, type Page } from "@playwright/test";

/** Seed defaults locally; override per environment with env vars (never commit real ones). */
export const ACCOUNTS = {
  superadmin: { email: process.env.E2E_SUPERADMIN_EMAIL ?? "owner@caa-legal.app", password: process.env.E2E_SUPERADMIN_PASSWORD ?? "12345678" },
  admin: { email: process.env.E2E_ADMIN_EMAIL ?? "head.legal@caa.go.ug", password: process.env.E2E_ADMIN_PASSWORD ?? "12345678" },
  // Only used when the environment's seeded lawyers have a known password (local).
  lawyer: { email: process.env.E2E_LAWYER_EMAIL ?? "agnes.nakato@caa.go.ug", password: process.env.E2E_LAWYER_PASSWORD ?? "12345678" },
};

export const IS_LOCAL = !process.env.E2E_BASE_URL || /localhost|127\.0\.0\.1/.test(process.env.E2E_BASE_URL);

/** Collects uncaught page errors; call assertNoPageErrors at the end of a test. */
export function trackPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/**
 * Signs in through the real form. If the account is flagged to change its password and the
 * environment enforces that, completes the change with `newPassword` and returns it as the
 * account's current password.
 */
export async function login(page: Page, email: string, password: string, newPassword?: string): Promise<string> {
  await page.context().clearCookies();
  await page.goto("/login");
  // Auth pages hold no live streams, so "networkidle" is a reliable "hydrated" signal there —
  // submitting before hydration silently drops the action.
  await page.waitForLoadState("networkidle");
  await page.getByPlaceholder("Email address").fill(email);
  await page.getByPlaceholder("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60_000 });
  // The forced-change redirect fires after the (app) loading screen has already streamed, so
  // it arrives as a client-side navigation a moment *after* /dashboard shows in the address
  // bar. Wait until the page has settled into either the app shell or the change form.
  await page.goto("/");
  await page.locator('h1:has-text("Set a new password"), button:has-text("Sign Out")').first().waitFor({ timeout: 60_000 });

  if (page.url().includes("/change-password")) {
    if (!newPassword) throw new Error(`${email} was sent to /change-password but no newPassword was given`);
    await page.waitForLoadState("networkidle");
    await page.locator("#currentPassword").fill(password);
    await page.locator("#password").fill(newPassword);
    await page.locator("#confirmPassword").fill(newPassword);
    await page.getByRole("button", { name: "Set new password" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/change-password"), { timeout: 60_000 });
    return newPassword;
  }
  return password;
}

/** A page rendered without hitting the error boundary, 404, a forbidden redirect or the login page. */
export async function expectPageOk(page: Page, path: string) {
  // A navigation can be aborted by the network on the live site (ERR_ABORTED) — try once more.
  const response = await page.goto(path).catch(() => page.goto(path));
  expect(response?.status() ?? 0, `${path} HTTP status`).toBeLessThan(400);
  await page.waitForLoadState("domcontentloaded");
  const url = new URL(page.url());
  expect(url.pathname, `${path} redirected`).not.toMatch(/^\/(login|forbidden)/);
  await expect(page.getByText("This page didn't load"), `${path} hit the error boundary`).toHaveCount(0);
  await expect(page.getByText("Page not found"), `${path} is a 404`).toHaveCount(0);
}

/**
 * Picks an option in one of the app's <Select>s — rendered as a native <select> for short
 * lists and as a searchable combobox for long ones, and which one depends on the data, so
 * local and live can differ. `optionText` matches by substring; omit it to take the first
 * real option.
 */
export async function pickOption(page: Page, trigger: Locator, optionText?: string) {
  const tag = await trigger.evaluate((el) => el.tagName);
  if (tag === "SELECT") {
    const value = await trigger.evaluate((el, text) => {
      const opts = Array.from((el as HTMLSelectElement).options).filter((o) => o.value !== "");
      const match = text ? opts.find((o) => o.text.includes(text)) : opts[0];
      return match?.value ?? null;
    }, optionText ?? null);
    if (!value) throw new Error(`No option ${optionText ?? "(first)"} in native select`);
    await trigger.selectOption(value);
    return;
  }
  await trigger.click();
  if (optionText) await page.getByLabel("Search options").fill(optionText);
  // Scope to the open custom listbox — native <select>s elsewhere on the page also expose
  // (hidden) role="option" children, which would otherwise match first.
  const options = page.locator('[role="listbox"] [role="option"]:visible').filter({ hasNotText: /^Select|^Choose/ });
  await (optionText ? options.filter({ hasText: optionText }).first() : options.first()).click();
}

/** The visible text of a <Select>'s current choice — native select or searchable combobox. */
export async function selectedText(trigger: Locator) {
  return trigger.evaluate((el) =>
    el.tagName === "SELECT" ? ((el as HTMLSelectElement).selectedOptions[0]?.text ?? "") : (el.textContent ?? "").trim(),
  );
}

/** The control for a form field by its `name` — a native <select>, or the button of the custom
 *  combobox (which keeps the value in a hidden input of that name). Pass it to pickOption. */
export function fieldByName(scope: Page | Locator, name: string) {
  return scope.locator(`select[name="${name}"], div:has(> input[type="hidden"][name="${name}"]) > button`).first();
}

/** Admin adds a lawyer through the Users page (invite goes to a reserved @example.com address). */
export async function addLawyer(page: Page, who: { name: string; email: string }) {
  await page.goto("/users");
  await page.getByRole("button", { name: "Add lawyer" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add lawyer" });
  await dialog.locator("#lw-name").fill(who.name);
  await dialog.locator("#lw-email").fill(who.email);
  await dialog.getByRole("button", { name: /Add & send invite/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("cell", { name: new RegExp(who.name) }).first()).toBeVisible();
}

/** Superadmin sets a temporary password for a lawyer (the signed-in user must be the Superadmin). */
export async function resetPassword(page: Page, who: { name: string; temp: string }) {
  await page.goto("/superadmin/people");
  await page.getByRole("button", { name: `Reset ${who.name}'s password` }).click();
  const dialog = page.getByRole("dialog", { name: `Reset ${who.name}'s password` });
  await dialog.getByLabel("New password").fill(who.temp);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

/** Signs in as a lawyer made by addLawyer + resetPassword: the first time through the forced password change, afterwards directly. */
export async function signInAs(page: Page, who: { email: string; temp: string; password: string }) {
  try {
    who.password = await login(page, who.email, who.password);
  } catch {
    who.password = await login(page, who.email, who.temp, who.password);
  }
}

/** Admin opens the smallest valid case through the 9-step intake, leading with `leadName`; returns its path (/cases/<id>). */
export async function createMinimalCase(page: Page, title: string, leadName: string): Promise<string> {
  acceptDialogs(page);
  await page.goto("/cases/new");
  await page.getByRole("button", { name: "Discard" }).click(); // start clean: an older draft would pre-fill the form
  await page.waitForURL(/\/cases$/);
  await page.goto("/cases/new");
  await page.waitForLoadState("networkidle");
  const next = () => page.getByRole("button", { name: /Continue/ }).click();

  await page.locator("#i-title").fill(title);
  await pickOption(page, page.locator("#i-category"));
  await pickOption(page, page.locator("#i-type"), "Civil");
  await next();
  await page.getByRole("radio", { name: "Plaintiff" }).click();
  await next();
  for (const step of [3, 4, 5]) {
    await expect(page.getByText(`Step ${step} of 9`)).toBeVisible();
    await next();
  }
  await pickOption(page, page.locator("#r-lead"), leadName);
  await next();
  await pickOption(page, page.locator("#g-stage"));
  await next();
  await next(); // documents: none
  await expect(page.getByText("Step 9 of 9")).toBeVisible();
  await page.getByRole("button", { name: /Submit case/ }).click();
  await page.waitForURL(/\/cases\/(?!new)[^/?]+/, { timeout: 90_000 });
  return new URL(page.url()).pathname;
}

/** First *visible* element with this text — names also sit in hidden <option>s of team pickers. */
export function seen(page: Page, text: string) {
  return page.getByText(text).filter({ visible: true }).first();
}

/** Accept every confirm() dialog for the rest of the test (destructive menu actions use them). */
const hooked = new WeakSet<Page>();
export function acceptDialogs(page: Page) {
  if (hooked.has(page)) return; // a second listener would try to accept an already-accepted dialog and throw
  hooked.add(page);
  page.on("dialog", (d) => void d.accept().catch(() => {}));
}

/**
 * Removes every "E2E …" matter and lawyer through the Admin UI (the same Delete actions a person
 * would use, so they're audited and soft-deleted like any other). Used after the lifecycle story
 * — pass or fail — so a failing run never leaves test data behind on the live site.
 */
export async function cleanupE2E(page: Page, admin: { email: string; password: string }) {
  acceptDialogs(page);
  await login(page, admin.email, admin.password);

  for (let i = 0; i < 20; i++) {
    await page.goto("/cases");
    await page.waitForLoadState("networkidle");
    const row = page.getByText(/E2E Test Matter/).filter({ visible: true }).first();
    if (!(await row.isVisible())) break;
    await row.click();
    await page.waitForURL(/\/cases\/(?!new)[^/?]+/, { timeout: 60_000 });
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Delete case" }).click();
    await page.waitForURL(/\/cases$/, { timeout: 60_000 });
  }

  for (let i = 0; i < 40; i++) {
    await page.goto("/users");
    await page.waitForLoadState("networkidle");
    const first = page.locator("tbody tr", { hasText: "E2E Lawyer" }).first();
    if (!(await first.isVisible())) break;
    // Pin this exact row by its email — "first E2E row" would just move on to the next one.
    const email = (await first.textContent())?.match(/e2e-[\w.-]+@example\.com/)?.[0];
    if (!email) break;
    const row = page.locator("tbody tr", { hasText: email });
    await row.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Delete user" }).click();
    await expect(row).toHaveCount(0, { timeout: 30_000 });
  }
}
