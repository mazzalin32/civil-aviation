import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, acceptDialogs, cleanupE2E, expectPageOk, fieldByName, login, pickOption, seen, trackPageErrors } from "./helpers";

/** Today in Kampala as YYYY-MM-DD — the app's display zone, so "today" matches what it shows. */
const todayKampala = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date());

/** A real (tiny) one-page PDF, so the upload passes type checks and the preview can render it. */
function tinyPdf(text: string) {
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) body += `${String(off).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

/**
 * One full story, end to end, creating and then removing its own records — safe to run against
 * the live site. Everything it creates is named "E2E … <run id>" and uses @example.com addresses
 * (reserved: no real mailbox receives the invite/notification emails it triggers).
 *
 *   Admin adds a lawyer → changes their email → opens a matter with them as lead → writes a note
 *   → Superadmin resets that lawyer's password from People → the lawyer signs in and sees the
 *   matter → Admin assigns them a task and a deadline, adds a timeline event, uploads a document
 *   (preview + download), posts in the case discussion with a file and a recorded voice note, and
 *   opens the video call → the lawyer gets the notification, finds the task, deadline, message
 *   and voice note (and plays it), marks the task done, replies in the case and in the Chat Hub,
 *   and adds/removes a personal calendar entry → Admin deletes the matter and the lawyer → the
 *   lawyer can no longer sign in.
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

  const taskTitle = `E2E task ${RUN}`;
  const deadlineTitle = `E2E deadline ${RUN}`;
  const eventTitle = `E2E event ${RUN}`;
  const docName = `E2E document ${RUN}.pdf`;
  const attachName = `E2E attachment ${RUN}.pdf`;
  const adminMessage = `E2E admin message ${RUN}`;
  const lawyerReply = `E2E lawyer reply ${RUN}`;
  const hubMessage = `E2E hub message ${RUN}`;
  const personalTitle = `E2E personal ${RUN}`;

  test("Admin assigns the lawyer a task and a deadline, and adds a timeline event", async ({ page }) => {
    const errors = trackPageErrors(page);
    await asAdmin(page);

    // Task, from the case's Tasks tab.
    await page.goto(`${casePath}?tab=tasks`);
    // Scoped to the task form: the case header keeps a (hidden) deadline dialog with the same field names.
    const taskForm = page.locator("form:has([placeholder='e.g. Draft witness statement'])");
    await taskForm.getByPlaceholder("e.g. Draft witness statement").fill(taskTitle);
    await pickOption(page, fieldByName(taskForm, "assigneeId"), lawyerName);
    await taskForm.locator('input[name="dueAt"]').fill(todayKampala());
    await taskForm.getByRole("button", { name: "Add task" }).click();
    await expect(seen(page, taskTitle)).toBeVisible();
    await expect(seen(page, `${lawyerName} · Due`)).toBeVisible();
    // Due today is not overdue yet (it was, from 3am Kampala, before the fix).
    await expect(page.locator("div.rounded-card", { hasText: taskTitle }).last().getByText("Overdue")).toHaveCount(0);

    // Deadline, from the case menu — lands on the Hearings tab and the calendar.
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Add deadline" }).click();
    await page.locator("#se-title").fill(deadlineTitle);
    await page.locator("#se-date").fill(todayKampala());
    await pickOption(page, page.locator("#se-assignee"), lawyerName);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Added to the calendar")).toBeVisible();
    await page.goto(`${casePath}?tab=hearings`);
    await expect(seen(page, deadlineTitle)).toBeVisible();

    // Timeline event, from the header.
    await page.goto(casePath);
    await page.getByRole("button", { name: "Add event" }).first().click();
    await pickOption(page, page.locator("#ev-type"));
    await page.locator("#ev-title").fill(eventTitle);
    await page.locator("form:has(#ev-title)").getByRole("button", { name: "Add event" }).click();
    // Wait for the save to finish — leaving the page now would cancel it in flight.
    await expect(page.getByText("Event added")).toBeVisible({ timeout: 30_000 });
    await page.goto(`${casePath}?tab=timeline`);
    await expect(seen(page, eventTitle)).toBeVisible();

    // The calendar shows the deadline today; clicking it opens the details with a link back.
    await page.goto("/calendar");
    await page.getByRole("button", { name: "List" }).click(); // month cells collapse busy days into "+N more"
    await expect(page.getByText(/all-day/i).first()).toBeVisible(); // a day, not "3:00am"
    await seen(page, deadlineTitle).click();
    await expect(page.getByRole("link", { name: "Open case" })).toBeVisible();
    await page.keyboard.press("Escape");

    // The phone-calendar feed carries it as an all-day item on its date, not a 3am slot.
    await page.getByRole("button", { name: /Subscribe/ }).click();
    const feedText = page.getByText(/\/api\/calendar\/feed\.ics\?token=/).first();
    const feedPath = (await feedText.textContent())!.match(/\/api\/calendar\/feed\.ics\?token=[\w-]+/)![0];
    const feed = await (await page.request.get(feedPath)).text();
    expect(feed).toContain(`DTSTART;VALUE=DATE:${todayKampala().replace(/-/g, "")}`);
    expect(errors).toEqual([]);
  });

  test("Admin uploads a document, previews it and downloads it", async ({ page }) => {
    const errors = trackPageErrors(page);
    await asAdmin(page);
    await page.goto(`${casePath}?tab=documents`);
    await page.getByRole("button", { name: "Upload document" }).click();
    const form = page.locator("form:has(#doc-folder)");
    await form.locator('input[type="file"]').setInputFiles({ name: docName, mimeType: "application/pdf", buffer: tinyPdf(`E2E ${RUN}`) });
    await expect(form.getByText(docName)).toBeVisible();
    await form.getByRole("button", { name: "Upload", exact: true }).click();
    // The slide-over stays mounted off-screen once closed, so wait for the new row instead.
    await expect(page.getByTitle(`Preview ${docName}`).first()).toBeVisible({ timeout: 60_000 });

    await page.getByTitle(`Preview ${docName}`).first().click();
    const frame = page.locator(`iframe[title="${docName}"]`);
    await expect(frame).toBeVisible();
    const viewUrl = await frame.getAttribute("src");
    expect(viewUrl).toMatch(/\/api\/documents\/.+action=view/);

    // The permission-checked route decrypts and serves the real bytes.
    const dl = await page.request.get(viewUrl!.replace("action=view", "action=download"));
    expect(dl.status()).toBe(200);
    expect(dl.headers()["content-type"]).toContain("pdf");
    expect((await dl.body()).subarray(0, 5).toString()).toBe("%PDF-");
    await page.getByRole("button", { name: "Close preview" }).click();
    await expect(frame).toBeHidden();

    // And with no session, the same link is refused.
    const anon = await page.context().browser()!.newContext();
    const refused = await anon.request.get(new URL(viewUrl!, page.url()).toString(), { maxRedirects: 0 });
    expect(refused.status()).not.toBe(200);
    await anon.close();
    expect(errors).toEqual([]);
  });

  test("Admin posts in the case discussion with a file and a recorded voice note, and opens the video call", async ({ page }) => {
    const errors = trackPageErrors(page);
    await asAdmin(page);
    await page.goto(`${casePath}?tab=discussion`);
    const composer = page.locator("form:has(textarea[placeholder^='Write a message'])");

    // Through the real paperclip button; retried, because a click that lands before the page has
    // hydrated opens no file chooser.
    await expect(async () => {
      const chooser = page.waitForEvent("filechooser", { timeout: 3_000 });
      await composer.getByRole("button", { name: "Upload a file" }).click();
      await (await chooser).setFiles({ name: attachName, mimeType: "application/pdf", buffer: tinyPdf("attachment") });
      await expect(composer.getByText(attachName)).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });

    // Voice note: Chrome runs with a fake microphone (see playwright.config.ts).
    await composer.getByRole("button", { name: "Record a voice note" }).click();
    await expect(composer.getByRole("button", { name: "Stop recording" })).toBeVisible();
    // Live waves + timer while recording.
    await expect(composer.getByTestId("recording-meter")).toBeVisible();
    await expect(composer.getByTestId("recording-meter")).toContainText(/0:0[1-9]/);
    if (process.env.E2E_SHOTS) await composer.screenshot({ path: test.info().outputPath("recording.png") });
    await page.waitForTimeout(1500);
    await composer.getByRole("button", { name: "Stop recording" }).click();
    await expect(composer.getByText(/Voice note\.(webm|ogg)/)).toBeVisible();

    await composer.locator("textarea").fill(adminMessage);
    await composer.getByRole("button", { name: "Send" }).click();
    await expect(seen(page, adminMessage)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTitle(`Preview ${attachName}`).first()).toBeVisible();
    await expect(page.getByTestId("voice-note").first()).toBeVisible();

    // Video call: the panel gets a LiveKit token and joins the room (fake camera + mic).
    await page.getByRole("button", { name: "Start video call" }).click();
    await expect(page.getByText("Case video call")).toBeVisible();
    await expect(page.locator(".lk-video-conference, .lk-room-container").first()).toBeVisible({ timeout: 45_000 });
    await expect(page.locator(".lk-control-bar").first()).toBeVisible({ timeout: 45_000 });
    await page.getByRole("button", { name: "Leave call" }).click();
    await expect(page.getByText("Case video call")).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("The lawyer is notified, completes the task, plays the voice note and replies", async ({ page }) => {
    const errors = trackPageErrors(page);
    await login(page, lawyerEmail, lawyerPassword);

    await expect(page.getByRole("button", { name: /^Notifications \(\d+ unread\)$/ })).toBeVisible();

    await page.goto("/tasks");
    await expect(seen(page, taskTitle)).toBeVisible();
    await page.goto(`${casePath}?tab=tasks`);
    const taskRow = page.locator("div.rounded-card", { hasText: taskTitle }).last();
    await taskRow.getByRole("button", { name: "Mark done" }).click();
    await expect(taskRow.getByRole("button", { name: "Reopen" })).toBeVisible();

    await page.goto("/calendar");
    await page.getByRole("button", { name: "List" }).click();
    await expect(seen(page, deadlineTitle)).toBeVisible();

    await page.goto(`${casePath}?tab=discussion`);
    await expect(seen(page, adminMessage)).toBeVisible();
    // The voice note plays inline: its real waveform is decoded from the recording, and the
    // position moves while it plays.
    const note = page.getByTestId("voice-note").first();
    await note.getByRole("button", { name: "Play voice note" }).click();
    await expect(note).toHaveAttribute("data-waveform", "real", { timeout: 20_000 });
    const position = note.getByRole("slider", { name: "Voice note position" });
    await expect.poll(async () => Number(await position.getAttribute("aria-valuemax")), { timeout: 20_000 }).toBeGreaterThan(0);
    await expect.poll(async () => Number(await position.getAttribute("aria-valuenow")), { timeout: 20_000 }).toBeGreaterThan(0);
    if (process.env.E2E_SHOTS) await note.locator("xpath=ancestor::li[1]").screenshot({ path: test.info().outputPath("voice-note.png") });

    await page.getByTitle(`Preview ${attachName}`).first().click();
    await expect(page.locator(`iframe[title="${attachName}"]`)).toBeVisible();
    await page.getByRole("button", { name: "Close preview" }).click();

    const composer = page.locator("form:has(textarea[placeholder^='Write a message'])");
    await composer.locator("textarea").fill(lawyerReply);
    await composer.getByRole("button", { name: "Send" }).click();
    await expect(seen(page, lawyerReply)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("The lawyer posts from the Chat Hub and adds a personal calendar entry", async ({ page }) => {
    const errors = trackPageErrors(page);
    acceptDialogs(page);
    await login(page, lawyerEmail, lawyerPassword);

    const matterId = casePath.split("/").pop();
    await page.goto(`/chat?caseId=${matterId}`);
    await expect(seen(page, lawyerReply)).toBeVisible();
    // Retried: on the slower live site, text typed before the page finished loading is wiped when
    // it does, and the click then sends nothing.
    await expect(async () => {
      await page.locator("textarea:visible").last().fill(hubMessage);
      await page.getByRole("button", { name: "Send" }).last().click();
      await expect(seen(page, hubMessage)).toBeVisible({ timeout: 6_000 });
    }).toPass({ timeout: 60_000 });

    await page.goto("/calendar");
    await page.getByRole("button", { name: "Personal entry" }).click();
    const form = page.locator("form:has(#pe-title)");
    await form.locator("#pe-title").fill(personalTitle);
    await form.locator("#pe-start").fill(`${todayKampala()}T10:00`);
    await form.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Entry added")).toBeVisible();
    await page.getByRole("button", { name: "List" }).click();
    await seen(page, personalTitle).click();
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText(personalTitle).filter({ visible: true })).toHaveCount(0);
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

  // Whatever happened above — pass or fail — leave no test records behind.
  test.afterAll(async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    try {
      await cleanupE2E(await context.newPage(), ACCOUNTS.admin);
    } finally {
      await context.close();
    }
  });

  test("The deleted lawyer can no longer sign in", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("Email address").fill(lawyerEmail);
    await page.getByPlaceholder("Password").fill(lawyerPassword);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  });
});
