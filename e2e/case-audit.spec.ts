import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, acceptDialogs, cleanupE2E, login, pickOption, seen, selectedText, trackPageErrors } from "./helpers";
import { tinyPdf } from "./pdf";

/**
 * The core of the product, checked field by field: a case is created with EVERY intake field
 * filled, and the test proves each value is (1) read back on the review step, (2) shown on the
 * case page, (3) stored correctly in the database — including the encrypted document, the team
 * assignments and the audit trail — then that the case can be edited, found, and is visible to
 * exactly the right people as its confidentiality and team change.
 *
 * Creates its own lawyers and case ("E2E …", @example.com) and removes them afterwards, so it is
 * safe against the live site. The database checks run only when E2E_DATABASE_URL is given
 * (locally); everything else runs everywhere.
 */

const DAY = 86_400_000;
const kampalaDay = (offsetDays = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date(Date.now() + offsetDays * DAY));
/** How the app shows a date ("14 Mar 2026"). */
const shown = (iso: string) => new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

type Db = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>; end: () => Promise<void> };
async function database(): Promise<Db | null> {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) return null;
  const { Client, types } = await import("pg");
  // Keep DATE columns as the stored "YYYY-MM-DD" — the driver's default turns them into local
  // midnight, which reads back as the previous day in UTC east of Greenwich.
  types.setTypeParser(1082, (v: string) => v);
  // Prisma writes timestamps as UTC into "timestamp without time zone" — read them back as UTC too.
  types.setTypeParser(1114, (v: string) => new Date(`${v.replace(" ", "T")}Z`));
  const client = new Client({ connectionString: url });
  await client.connect();
  return client as unknown as Db;
}

test.describe.serial("case audit: every field, stored, shown, edited, and access-controlled", () => {
  const RUN = Date.now().toString(36);
  const lead = { name: `E2E Lawyer ${RUN} Lead`, email: `e2e-${RUN}-lead@example.com`, temp: `E2e-Temp-${RUN}-L1a`, password: `E2e-Real-${RUN}-L2b` };
  const support = { name: `E2E Lawyer ${RUN} Support`, email: `e2e-${RUN}-support@example.com` };
  const outsider = { name: `E2E Lawyer ${RUN} Outsider`, email: `e2e-${RUN}-out@example.com`, temp: `E2e-Temp-${RUN}-O1a`, password: `E2e-Real-${RUN}-O2b` };

  const v = {
    title: `E2E Test Matter ${RUN} Audit v Skyline Cargo Ltd`,
    reportedBy: "External law firm",
    reportMethod: "Email",
    description: `E2E description ${RUN}: cargo handling dispute at Entebbe.`,
    causeDate: "2026-03-14",
    amount: "250,000,000",
    counter: "12,500,000",
    partyName: `E2E Skyline Cargo ${RUN}`,
    partyType: "Company",
    partyContact: `legal-${RUN}@example.com`,
    partyAddress: "Plot 9 Entebbe Road",
    processNature: "Plaint",
    issued: "2026-10-01",
    received: "2026-10-03",
    responseDeadline: kampalaDay(20),
    receivedBy: "Registry Clerk Okello",
    witness: `E2E Witness ${RUN}`,
    witnessOrg: "Entebbe Tower",
    witnessRole: "Key witness",
    station: "Kampala",
    courtNo: `HCCS-${RUN}-2026`,
    filed: "2026-10-05",
    jurisdiction: "Commercial",
    judge: "Hon. Lady Justice E2E",
    eccmis: `ECC-${RUN}`,
    eccmisUrl: `https://ecmis.judiciary.go.ug/case/${RUN}`,
    repStatus: "In-house and external counsel",
    counsel: "E2E Advocates & Co",
    counselContact: "+256 700 000 111",
    nextAction: kampalaDay(10),
    notes: `E2E internal note ${RUN}`,
    docName: `E2E intake ${RUN}.pdf`,
  };
  const pdf = tinyPdf(`E2E intake ${RUN}`);
  let casePath = "";
  let matterId = "";

  /** The case page as someone who mustn't see it: the not-found page, and none of the case.
   *  (A streamed page has already sent 200 before notFound() runs, so check what's shown.) */
  async function expectHidden(page: Page, path: string) {
    await page.goto(path);
    await expect(page.getByText("Page not found")).toBeVisible();
    await expect(page.getByText(v.title).filter({ visible: true })).toHaveCount(0);
    await expect(page.getByText(v.partyName).filter({ visible: true })).toHaveCount(0);
  }

  async function asAdmin(page: Page) {
    await login(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
  }

  async function addLawyer(page: Page, who: { name: string; email: string }) {
    await page.goto("/users");
    await page.getByRole("button", { name: "Add lawyer" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Add lawyer" });
    await dialog.locator("#lw-name").fill(who.name);
    await dialog.locator("#lw-email").fill(who.email);
    await dialog.getByRole("button", { name: /Add & send invite/ }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("cell", { name: new RegExp(who.name) }).first()).toBeVisible();
  }

  async function resetPassword(page: Page, who: { name: string; temp: string }) {
    await page.goto("/superadmin/people");
    await page.getByRole("button", { name: `Reset ${who.name}'s password` }).click();
    const dialog = page.getByRole("dialog", { name: `Reset ${who.name}'s password` });
    await dialog.getByLabel("New password").fill(who.temp);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  }

  async function signInAs(page: Page, who: { email: string; temp: string; password: string }) {
    // First sign-in goes through the forced change; afterwards the real password works directly.
    try {
      who.password = await login(page, who.email, who.password);
    } catch {
      who.password = await login(page, who.email, who.temp, who.password);
    }
  }

  test("setup: Admin adds three lawyers; Superadmin sets passwords for two", async ({ page }) => {
    await asAdmin(page);
    for (const who of [lead, support, outsider]) await addLawyer(page, who);
    await login(page, ACCOUNTS.superadmin.email, ACCOUNTS.superadmin.password);
    await resetPassword(page, lead);
    await resetPassword(page, outsider);
  });

  test("Admin fills in every intake field, and the review step reads every one back", async ({ page }) => {
    const errors = trackPageErrors(page);
    acceptDialogs(page);
    await asAdmin(page);
    await page.goto("/cases/new");
    await page.getByRole("button", { name: "Discard" }).click();
    await page.waitForURL(/\/cases$/);
    await page.goto("/cases/new");
    await page.waitForLoadState("networkidle");
    const next = async (step: number) => {
      await page.getByRole("button", { name: /Continue/ }).click();
      await expect(page.getByText(`Step ${step} of 9`)).toBeVisible();
    };

    // 1. Identification
    await page.locator("#i-title").fill(v.title);
    await pickOption(page, page.locator("#i-category"));
    await pickOption(page, page.locator("#i-type"), "Civil");
    await page.locator("#i-time").fill("09:30");
    await pickOption(page, page.locator("#i-by"), v.reportedBy);
    await pickOption(page, page.locator("#i-method"), v.reportMethod);
    await page.locator("#i-cause").fill(v.causeDate);
    await page.locator("#i-amount").fill("12.5"); // not a whole number of shillings
    await page.getByRole("button", { name: /Continue/ }).click();
    await expect(page.getByText("Enter a whole number of shillings")).toBeVisible();
    await page.locator("#i-amount").fill(v.amount);
    await page.locator("#i-against").fill(v.counter);
    await page.locator("#i-desc").fill(v.description);
    await next(2);

    // 2. Position & main other party
    await page.getByRole("radio", { name: "Defendant" }).click();
    await page.locator("#p-name").fill(v.partyName);
    await pickOption(page, page.locator("#p-type"), v.partyType);
    await page.locator("#p-contact").fill(v.partyContact);
    await page.locator("#p-address").fill(v.partyAddress);
    await next(3);

    // 3. Service
    await page.getByRole("radio", { name: /CAA has been served/ }).click();
    await pickOption(page, page.locator("#s-nature"), v.processNature);
    await page.locator("#s-issued").fill(v.issued);
    await page.locator("#s-received").fill(v.received);
    await page.locator("#s-deadline").fill(v.responseDeadline);
    await page.locator("#s-by").fill(v.receivedBy);
    await pickOption(page, page.locator("#s-recipient"), lead.name);
    await next(4);

    // 4. Other parties
    await page.locator("#pt-name-0").fill(v.witness);
    await page.locator("#pt-org-0").fill(v.witnessOrg);
    await pickOption(page, page.locator("#pt-type-0"), "Individual");
    await page.locator("#pt-role-0").fill(v.witnessRole);
    await next(5);

    // 5. Court — a bad ECCMIS link is refused with a visible message
    await pickOption(page, page.locator("#c-forum"));
    const forumName = (await selectedText(page.locator("#c-forum"))).split(" — ")[0];
    await page.locator("#c-station").fill(v.station);
    await page.locator("#c-no").fill(v.courtNo);
    await page.locator("#c-filed").fill(v.filed);
    await pickOption(page, page.locator("#c-jur"), v.jurisdiction);
    await page.locator("#c-judge").fill(v.judge);
    await page.locator("#c-eccmis").fill(v.eccmis);
    await page.locator("#c-eccmis-url").fill("javascript:alert(1)");
    await page.getByRole("button", { name: /Continue/ }).click();
    await expect(page.getByText("Enter a link starting with https://")).toBeVisible();
    await page.locator("#c-eccmis-url").fill(v.eccmisUrl);
    await next(6);

    // 6. Representation
    await pickOption(page, page.locator("#r-status"), v.repStatus);
    await pickOption(page, page.locator("#r-lead"), lead.name);
    await page.locator("#r-firm").fill(v.counsel);
    await page.locator("#r-contact").fill(v.counselContact);
    await page.getByRole("button", { name: support.name, exact: true }).click();
    await next(7);

    // 7. Stage
    await pickOption(page, page.locator("#g-stage"));
    const stageName = await selectedText(page.locator("#g-stage"));
    await pickOption(page, page.locator("#g-priority"), "High");
    await pickOption(page, page.locator("#g-conf"), "Confidential");
    await page.locator("#g-next").fill(v.nextAction);
    await page.locator("#g-notes").fill(v.notes);
    await next(8);

    // 8. Documents
    await page.locator('input[type="file"]').setInputFiles({ name: v.docName, mimeType: "application/pdf", buffer: pdf });
    await expect(seen(page, v.docName)).toBeVisible();
    await next(9);

    // 9. Review: every value is read back.
    for (const text of [
      v.title, v.reportedBy, v.reportMethod, shown(v.causeDate), "UGX 250,000,000", "UGX 12,500,000", v.description,
      v.partyName, v.partyContact, v.partyAddress, "CAA has been served", v.processNature, shown(v.issued), shown(v.received),
      shown(v.responseDeadline), v.receivedBy, v.witness, forumName, v.station, v.courtNo, shown(v.filed), v.jurisdiction,
      v.judge, v.eccmis, v.eccmisUrl, v.repStatus, lead.name, support.name, v.counsel, v.counselContact, stageName,
      "High", "Confidential", shown(v.nextAction), v.docName, v.notes,
    ]) {
      await expect(seen(page, text), `review shows "${text}"`).toBeVisible();
    }

    await page.getByRole("button", { name: /Submit case/ }).click();
    await page.waitForURL(/\/cases\/(?!new)[^/?]+/, { timeout: 90_000 });
    casePath = new URL(page.url()).pathname;
    matterId = casePath.split("/").pop()!;
    await expect(page.getByRole("heading", { name: v.title })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the case page shows every value that was entered", async ({ page }) => {
    const errors = trackPageErrors(page);
    await asAdmin(page);
    await page.goto(casePath);
    for (const text of [
      v.title, "High priority", "Confidential", v.courtNo, `ECCMIS ${v.eccmis}`, v.description, v.reportedBy, v.reportMethod,
      shown(v.causeDate), "CAA is Defendant", v.partyName, v.partyContact, v.partyAddress, v.witness, v.witnessOrg,
      "CAA has been served", v.processNature, shown(v.issued), shown(v.received), shown(v.responseDeadline), v.receivedBy,
      v.station, shown(v.filed), v.jurisdiction, v.judge, v.repStatus, v.counsel, v.counselContact, "UGX 250,000,000", "UGX 12,500,000",
      lead.name, support.name,
    ]) {
      await expect(seen(page, text), `case page shows "${text}"`).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "Open in ECCMIS" })).toHaveAttribute("href", v.eccmisUrl);
    await expect(seen(page, "Response deadline")).toBeVisible();
    await expect(seen(page, "Next action due")).toBeVisible();

    await page.goto(`${casePath}?tab=notes`);
    await expect(seen(page, v.notes)).toBeVisible();
    await page.goto(`${casePath}?tab=documents`);
    await expect(seen(page, v.docName)).toBeVisible();
    await page.goto(`${casePath}?tab=hearings`);
    await expect(seen(page, "Response deadline")).toBeVisible();
    await page.goto(`${casePath}?tab=activity`);
    await expect(seen(page, "Case created")).toBeVisible();
    await expect(seen(page, "Document uploaded")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the database holds exactly what was entered — record, team, parties, deadlines, encrypted file, audit", async () => {
    const db = await database();
    test.skip(!db, "set E2E_DATABASE_URL to check the stored rows directly");
    try {
      const m = (await db!.query(`select * from "Matter" where id = $1`, [matterId])).rows[0];
      expect(m).toBeTruthy();
      const day = (d: unknown) => (typeof d === "string" ? d : (d as Date).toISOString().slice(0, 10));
      expect(m.title).toBe(v.title);
      expect(m.reference).toMatch(/^UCAA\/[A-Z]+\/\d{4}\/\d{4}$/);
      expect(m.status).toBe("OPEN");
      expect(m.ucaaRole).toBe("DEFENDANT");
      expect(m.priority).toBe("HIGH");
      expect(m.confidentiality).toBe("CONFIDENTIAL");
      expect(m.description).toBe(v.description);
      expect(m.reportedBy).toBe(v.reportedBy);
      expect(m.reportMethod).toBe(v.reportMethod);
      expect(day(m.causeOfActionDate)).toBe(v.causeDate);
      expect(String(m.amountClaimed)).toBe("250000000");
      expect(String(m.amountAgainst)).toBe("12500000");
      expect((m.reportedAt as Date).toISOString()).toBe(new Date(`${kampalaDay()}T09:30:00+03:00`).toISOString()); // stored UTC, entered as Kampala time
      expect(m.serviceDirection).toBe("CAA_SERVED");
      expect(m.processNature).toBe(v.processNature);
      expect(day(m.processIssuedAt)).toBe(v.issued);
      expect(day(m.processReceivedAt)).toBe(v.received);
      expect(m.receivedBy).toBe(v.receivedBy);
      expect(m.courtStation).toBe(v.station);
      expect(m.courtCaseNo).toBe(v.courtNo);
      expect(day(m.filedAt)).toBe(v.filed);
      expect(m.jurisdiction).toBe(v.jurisdiction);
      expect(m.judge).toBe(v.judge);
      expect(m.eccmisNo).toBe(v.eccmis);
      expect(m.eccmisUrl).toBe(v.eccmisUrl);
      expect(m.representationStatus).toBe(v.repStatus);
      expect(m.externalCounselName).toBe(v.counsel);
      expect(m.externalCounselContact).toBe(v.counselContact);
      expect(m.forumId).toBeTruthy();
      expect(m.currentStageId).toBeTruthy();
      expect(m.deletedAt).toBeNull();

      const recipient = (await db!.query(`select name from "User" where id = $1`, [m.legalRecipientId])).rows[0];
      expect(recipient?.name).toBe(lead.name);

      const team = (await db!.query(`select u.name, a.role from "MatterAssignment" a join "User" u on u."id" = a."userId" where a."matterId" = $1 and a."removedAt" is null order by a.role`, [matterId])).rows;
      expect(team).toEqual([{ name: lead.name, role: "LEAD" }, { name: support.name, role: "SUPPORT" }]);

      const parties = (await db!.query(`select name, kind, "partyType", email, address, organisation, "roleInMatter" from "Party" where "matterId" = $1 order by kind`, [matterId])).rows;
      expect(parties).toEqual([
        { name: v.partyName, kind: "OPPOSING", partyType: v.partyType, email: v.partyContact, address: v.partyAddress, organisation: null, roleInMatter: "Main other party" },
        { name: v.witness, kind: "WITNESS", partyType: "Individual", email: null, address: null, organisation: v.witnessOrg, roleInMatter: v.witnessRole },
      ]);

      const entries = (await db!.query(`select title, kind, "startsAt", "isCritical", "assigneeId" from "CalendarEntry" where "matterId" = $1 order by "startsAt"`, [matterId])).rows;
      expect(entries.map((e) => [e.title, e.kind])).toEqual([["Next action due", "DEADLINE"], [`Response deadline — ${v.processNature}`, "DEADLINE"]]);
      // "Due on a date" = the end of that day in Kampala, stored as UTC.
      expect((entries[1].startsAt as Date).toISOString()).toBe(new Date(`${v.responseDeadline}T23:59:00+03:00`).toISOString());
      expect(entries[1].isCritical).toBe(true);

      const notes = (await db!.query(`select body, "isPrivate" from "Note" where "matterId" = $1`, [matterId])).rows;
      expect(notes).toEqual([{ body: v.notes, isPrivate: false }]);
      const stageMoves = (await db!.query(`select note from "MatterStage" where "matterId" = $1`, [matterId])).rows;
      expect(stageMoves).toEqual([{ note: "Case opened" }]);

      // The document: metadata in the database, bytes encrypted on disk, hash of the original.
      const doc = (await db!.query(
        `select d.name, d.confidentiality, d.tags, v."storageKey", v.sha256, v."mimeType", v.size, v."encryptedDataKey", v.iv, v."authTag", v."scanStatus"
           from "Document" d join "DocumentVersion" v on v.id = d."currentVersionId" where d."matterId" = $1`,
        [matterId],
      )).rows;
      expect(doc).toHaveLength(1);
      expect(doc[0].name).toBe(v.docName);
      expect(doc[0].confidentiality).toBe("CONFIDENTIAL"); // inherits the case's level
      expect(doc[0].mimeType).toBe("application/pdf");
      expect(doc[0].size).toBe(pdf.length);
      expect(doc[0].sha256).toBe(createHash("sha256").update(pdf).digest("hex"));
      for (const k of ["encryptedDataKey", "iv", "authTag"]) expect(String(doc[0][k]).length).toBeGreaterThan(10);
      if (process.env.E2E_STORAGE_DIR) {
        const stored = await readFile(path.join(process.env.E2E_STORAGE_DIR, String(doc[0].storageKey)));
        expect(stored.includes(Buffer.from("%PDF")), "file on disk must not be readable plaintext").toBe(false);
        expect(stored.includes(Buffer.from(`E2E intake ${RUN}`))).toBe(false);
      }

      const audit = (await db!.query(`select action from "AuditLog" where "entityId" = $1 order by "createdAt"`, [matterId])).rows.map((r) => r.action);
      expect(audit).toContain("matter.create");
    } finally {
      await db?.end();
    }
  });

  test("Admin edits the details; the page, the database and the activity log all show the change", async ({ page }) => {
    const errors = trackPageErrors(page);
    await asAdmin(page);
    await page.goto(casePath);
    await page.getByRole("button", { name: "Edit details" }).click();
    const panel = page.getByRole("dialog", { name: "Edit case details" });
    await expect(panel.locator("#ed-title")).toHaveValue(v.title);
    await expect(panel.locator("#ed-amount")).toHaveValue(v.amount);
    await expect(panel.locator("#ed-eccmis-url")).toHaveValue(v.eccmisUrl);
    await panel.locator("#ed-judge").fill("Hon. Justice E2E Edited");
    await panel.locator("#ed-amount").fill("300,000,000");
    await panel.locator("#ed-no").fill(`${v.courtNo}-A`);
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(panel).toBeHidden();
    await expect(seen(page, "Hon. Justice E2E Edited")).toBeVisible();
    await expect(seen(page, "UGX 300,000,000")).toBeVisible();
    await expect(seen(page, `${v.courtNo}-A`)).toBeVisible();

    await page.goto(`${casePath}?tab=activity`);
    const entry = page.locator("li", { hasText: "Case details edited" }).first();
    await expect(entry).toBeVisible();
    await expect(entry.getByText("Judicial officer")).toBeVisible();
    await expect(entry.getByText("300000000")).toBeVisible();

    const db = await database();
    if (db) {
      try {
        const m = (await db.query(`select judge, "amountClaimed", "courtCaseNo" from "Matter" where id = $1`, [matterId])).rows[0];
        expect(m).toEqual({ judge: "Hon. Justice E2E Edited", amountClaimed: "300000000", courtCaseNo: `${v.courtNo}-A` });
        const row = (await db.query(`select before, after from "AuditLog" where "entityId" = $1 and action = 'matter.details.update'`, [matterId])).rows[0];
        expect(row.before).toEqual({ judge: v.judge, amountClaimed: "250000000", courtCaseNo: v.courtNo });
        expect(row.after).toEqual({ judge: "Hon. Justice E2E Edited", amountClaimed: "300000000", courtCaseNo: `${v.courtNo}-A` });
      } finally {
        await db.end();
      }
    }
    expect(errors).toEqual([]);
  });

  test("the case can be found by court number, ECCMIS number, party name, value — and from Ctrl K", async ({ page }) => {
    await asAdmin(page);
    for (const q of [`${v.courtNo}-A`, v.eccmis, v.partyName]) {
      await page.goto(`/cases?q=${encodeURIComponent(q)}`);
      await expect(seen(page, v.title), `search "${q}"`).toBeVisible();
    }
    await page.goto(`/cases?valueMin=299000000&valueMax=301000000`);
    await expect(seen(page, v.title)).toBeVisible();
    await page.goto(`/cases?valueMin=abc`); // nonsense in the value filter must not crash the page
    await expect(page.getByText("This page didn't load")).toHaveCount(0);

    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    const search = page.getByRole("dialog", { name: "Search" });
    await search.getByRole("textbox").fill(v.eccmis);
    await expect(search.getByText(v.title)).toBeVisible();
    await search.getByRole("textbox").press("Enter");
    await page.waitForURL(new RegExp(casePath));
  });

  test("the lead lawyer sees and edits the case, but can't change its team or confidentiality", async ({ page }) => {
    const errors = trackPageErrors(page);
    await signInAs(page, lead);
    await page.goto("/cases");
    await expect(seen(page, v.title)).toBeVisible();
    await page.goto(casePath);
    await expect(page.getByRole("button", { name: "Add people" })).toHaveCount(0);
    await page.getByRole("button", { name: "Edit details" }).click();
    const panel = page.getByRole("dialog", { name: "Edit case details" });
    await expect(panel.locator("#ed-conf")).toBeDisabled();
    await panel.locator("#ed-station").fill("Kampala Central");
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(panel).toBeHidden();
    await expect(seen(page, "Kampala Central")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Admin makes it Highly Confidential: a lawyer not on it can no longer find or open it, its team still can", async ({ page }) => {
    await asAdmin(page);
    await page.goto(`${casePath}?tab=documents`);
    const docHref = await page.locator('a[href^="/api/documents/"]').first().getAttribute("href");
    await page.goto(casePath);
    await page.getByRole("button", { name: "Edit details" }).click();
    const panel = page.getByRole("dialog", { name: "Edit case details" });
    await pickOption(page, panel.locator("#ed-conf"), "Highly confidential");
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(panel).toBeHidden();
    await expect(seen(page, "Highly confidential")).toBeVisible();

    // The outsider: not in the list, not in search, not on the calendar; the page and the file 404.
    await signInAs(page, outsider);
    await page.goto("/cases");
    await expect(page.getByText(v.title).filter({ visible: true })).toHaveCount(0);
    await page.goto(`/cases?q=${encodeURIComponent(v.eccmis)}`);
    await expect(page.getByText(v.title).filter({ visible: true })).toHaveCount(0);
    await expectHidden(page, casePath);
    if (docHref) {
      const file = await page.request.get(docHref.replace(/action=\w+/, "action=view"), { maxRedirects: 0 });
      expect(file.status()).toBe(404);
    }
    await page.goto("/calendar");
    await expect(page.getByText("Response deadline").filter({ visible: true })).toHaveCount(0);
    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    await page.getByRole("dialog", { name: "Search" }).getByRole("textbox").fill(v.eccmis);
    await expect(page.getByText("Nothing matches that")).toBeVisible();

    // The lead (on the team) still sees it.
    await signInAs(page, lead);
    await page.goto("/cases");
    await expect(seen(page, v.title)).toBeVisible();
    await page.goto(casePath);
    await expect(page.getByRole("heading", { name: v.title })).toBeVisible();
  });

  test("Admin moves the lead to the outsider: access follows the team, history is kept", async ({ page }) => {
    await asAdmin(page);
    await page.goto(casePath);
    await page.getByRole("button", { name: "Add people" }).click();
    const dialog = page.getByRole("dialog", { name: "Case team — add or change people" });
    await pickOption(page, dialog.locator("#ra-lead"), outsider.name);
    await dialog.locator("#ra-reason").fill("E2E handover");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(seen(page, outsider.name)).toBeVisible();

    // Reopening shows the team as it is now — not as it was when the page loaded.
    await page.getByRole("button", { name: "Add people" }).click();
    await expect(page.getByRole("dialog", { name: "Case team — add or change people" }).locator("#ra-lead")).toContainText(outsider.name);
    await page.keyboard.press("Escape");

    await signInAs(page, lead); // no longer on this Highly Confidential case
    await expectHidden(page, casePath);
    await signInAs(page, outsider); // now leads it
    await page.goto(casePath);
    await expect(page.getByRole("heading", { name: v.title })).toBeVisible();

    const db = await database();
    if (db) {
      try {
        const rows = (await db.query(
          `select u.name, a.role, a."removedAt" is not null as removed from "MatterAssignment" a join "User" u on u.id = a."userId" where a."matterId" = $1 order by a."assignedAt"`,
          [matterId],
        )).rows;
        expect(rows).toContainEqual({ name: lead.name, role: "LEAD", removed: true });
        expect(rows).toContainEqual({ name: outsider.name, role: "LEAD", removed: false });
      } finally {
        await db.end();
      }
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
