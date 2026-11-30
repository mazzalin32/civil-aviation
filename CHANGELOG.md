# Changelog

## Chat step 2: reactions, forward, star, delete for me/everyone, emoji, read ticks, typing (2026-11-30)

WhatsApp-style chat features, in the Chat hub and the case Discussion tab, for case threads and the department channel.

**2a**
- **Reactions.** Hover a message → React: six one-tap emoji or the full picker (search, categories, recents). Chips under the message show counts and who (tooltip); click yours to take it back. Up to 5 different reactions per person per message. Only a single real emoji is accepted (server-checked). Live on everyone's screen via the sync poll (reactions bump the message's `updatedAt`). Audited.
- **Emoji button in both composers**, inserting at the cursor.
- **Forward** a message into up to 5 other chats you're on (a new message from you, labelled "Forwarded from <case reference | Department chat>"). Case-to-case keeps the uploaded files (same encrypted bytes re-listed); linked case documents and the department channel don't carry files. **Rules:** a Normal case's messages can go anywhere you can chat; a Confidential case's only to other case chats, never the organisation-wide department channel; a Highly Confidential case's nowhere. Each destination is checked on its own (case visible to you, you're on it, not closed). Audited per destination. Unit-tested (`forwardPolicy`).
- **Star** messages (private to you), with a "Starred" drawer per conversation that jumps to the message. Not audited (per-person view state).
- **Delete for me / for everyone.** The delete button now opens a dialog. "For me" hides it from your view only (it stays for everyone else, and after a reload). "For everyone" is the existing soft delete (author within 15 minutes, or an Admin) and now leaves a "This message was deleted" placeholder instead of vanishing. **Deleted words are no longer sent to anyone's browser except an Admin's** (the server blanks body, attachments and mentions), and an Admin can still open the original with "Show original". Replies no longer quote a deleted original.
- Pinning now shows at once on your own screen instead of waiting for the next poll.
- **Schema (migration `20261130110000_chat_reactions_stars_forwards`):** `MessageReaction`, `MessageUserState` (star / hidden), `forwardedFrom` on both message tables; each reaction/state row belongs to exactly one message (CHECK constraint).
- Messages are now serialized *for* a viewer (their stars, what they've hidden, whether they're an Admin): `ChatViewer` threads through `lib/chat/messages.ts`, `department.ts`, `sync.ts` and the actions. New server actions in `app/(app)/chat/message-actions.ts`.

**2b**
- **Ticks on your own messages:** ✓ sent, ✓✓ delivered to everyone else in the chat, blue ✓✓ read by everyone. "Delivered" is stamped when someone's screen receives the thread's newest message (once per new message, not per poll); "read" comes from the existing last-read markers. Pure logic in `lib/chat/receipts.ts` (unit-tested).
- **Message info** (on your own messages): who has read it (up to when), who has only received it, who hasn't yet.
- **"… is typing"** above the composer, reported at most every 3s while you type, shown for 6s, cleared when you send. Never shown to yourself.
- Both ride on the existing sync poll (`receipts` and `typing` are added to its answer).
- **Schema (migration `20261130120000_chat_receipts_typing`):** `ChatThreadPresence` (per person per conversation: `deliveredAt`, `typingAt`).

**Tests:** `e2e/chat-features.spec.ts` (6) and `e2e/chat-receipts.spec.ts` (4), two separate browsers each, plus the earlier `chat-live.spec.ts` updated for the new delete dialog. Delivery is proven separately from "read" by polling the sync endpoint as the lawyer without opening the chat. `acceptDialogs` is now idempotent per page. Unit tests: 114.


## Chat step 1: live updates that work on production; pages ~2× faster (2026-11-30)

- **Pages were slow because the server ran in Washington DC and the database is in Frankfurt.** Every query crossed the Atlantic. `vercel.json` now pins functions to `fra1`. Measured live as Admin: Dashboard 1.3s → 0.6s, Cases/Tasks/Calendar 1.2s → 0.5s.
- **Live chat didn't really work on production.** Messages, edits, pins, deletes and bell notifications were pushed through an in-memory event bus plus a held-open server-sent-events connection. On Vercel, several short-lived instances serve different people, so an event published on one instance only reached people connected to that same instance, and every open tab also tied up a function for up to 10 minutes. Replaced with **polling a "what changed since…" endpoint**, which works from any instance, and a tab that was asleep or offline catches up on everything it missed:
  - `GET /api/cases/[id]/chat/sync?since=` and `GET /api/chat/department/sync?since=` return the messages whose `updatedAt` moved (new, edited, pinned, deleted), same access rules as before. The open thread asks every 3s while the tab is visible (8s once quiet for 2 minutes), pauses when hidden, catches up immediately on return/reconnect, and backs off after errors.
  - `GET /api/live?since=` feeds the bell and the sidebar: new or refreshed notifications, the unread count, and silent department-channel messages. Every 8s (20s when quiet), same pause/catch-up behaviour. It still skips what a person muted and what they're already reading.
  - Overlap: each ask starts 15s before the server's last answer and messages merge by id, so a change committed a moment after a newer one is still caught.
  - Removed the three `/stream` routes, both in-memory buses (`src/lib/chat/event-bus.ts`, `src/lib/notifications/event-bus.ts`), `src/lib/sse.ts` and `use-chat-stream.ts`.
- **Migration `20261130100000_chat_live_sync_indexes`:** `GroupMessage.updatedAt` plus indexes on `(matterId, updatedAt)` and `(organizationId, updatedAt)`. Additive only.
- **Tests:** `e2e/chat-live.spec.ts` uses two separate browsers and checks, without a reload, that a post, an edit, a pin, a delete and a reply on one screen reach the other, that another person's bell toast and open case chat update live, that no stream connection is opened any more, and that the new endpoints refuse signed-out requests. The old event-bus unit tests became tests for the polling helpers (`messageChanged`, `newestChange`).
- **Verified:** `tsc`, `eslint`, `vitest` (99 tests) clean. Full Playwright suite: 38 passed locally and **37 passed live** (civil-aviation.vercel.app, commit `44efce8`), 0 failed, including the two-browser chat test on the live site. Test data removed after each run.
- Next steps in the chat plan (not started): reactions, forward, star, delete-for-me/everyone, read ticks, typing indicator, emoji picker; then pin/mute/archive conversations, drafts and media gallery; then turn-a-message-into-a-task and the other legal-specific extras.

## Core case audit: every intake field checked from form to database to screen; 15 problems fixed (2026-11-28)

A field-by-field audit of case creation, storage, display, editing, assignment and access, ahead of handoff. A new Playwright spec, `e2e/case-audit.spec.ts` (9 tests), now proves all of it on every run (see the last bullet). Fixed:

- **Highly Confidential cases were visible to every lawyer** (spec §9 says they are hidden from anyone not assigned). There is now one rule, `visibleMattersWhere()` / `canAccessMatter()` in `src/lib/authz.ts`: Admin plus the case's current team. It applies to the case page and every sub-action (404 for anyone else), the Matters list and its search, the dashboard counts, Tasks, Calendar, the `.ics` feed, the Documents library, Reports and their exports, and both file-download routes. A task on such a case can only be given to someone who can see it.
- **A case's details couldn't be changed after creation.** A typo in the title, court number or judge was permanent. Added **Edit details** on the Overview card: every intake field except the reference and matter type (the type owns the lifecycle). It's open to Admin plus the case's Lead/Support. Confidentiality changes are Admin-only. It's audited with exactly the changed fields (before → after), and the Activity tab now shows those as "was → now" instead of raw JSON.
- **Amount at stake, counter-claim and cause-of-action date had no way in.** They were in the database and shown in Key facts, reports and the value filter, but no form collected them. They're now on intake step 1 and in Edit details. Money is typed with commas, stored as whole UGX, and anything that isn't a whole number is refused.
- **The ECCMIS link was saved but never shown.** It's now an "Open in ECCMIS" link in Court & forum.
- **Links could be `javascript:` URLs.** The ECCMIS link, the case source link and the contract source link only accepted "a valid URL", which `javascript:alert(1)` is. They are now http(s) only.
- **A supporting lawyer could reassign the case team**, including removing the lead (the button was hidden but the server action allowed it). Reassigning is now Admin-only on the server too. Only active lawyers can be put on a case, at creation and on reassign. The category, court and legal recipient chosen at intake are checked as well.
- **The team dialog could undo a change.** It kept the team from when the page first loaded, so reopening it after a change showed the old team, and saving put it back. It now resets whenever the team changes.
- **Any lawyer could add hearings/deadlines to, or record outcomes on, a case they weren't on.** This now needs the case's team or an Admin. The assignee must be an active colleague.
- **A deactivated user's calendar subscription kept working**, feeding their old schedule to their phone. The `.ics` token now stops when the account is deactivated or deleted.
- **An upload could be linked as evidence to another case's timeline event**, and its folder wasn't checked. Both are now validated.
- **Typing letters in the Matters value filter crashed the page.** Now ignored.
- **The review step promised a "full read-back" but showed 13 of ~35 fields.** It now lists every field, grouped like the case page. Its dates use the same format as everywhere else.
- **"Not before a court" still saved court details typed before ticking it.** They're now dropped. A bad ECCMIS link on that step now shows its error (the step had no error display at all).
- **"Save & exit" could lose the last ~0.7s of typing**, and a pending autosave could bring back a draft just after the case was created. Both fixed.
- **The top-bar Search box did nothing** (no handler, no palette). It now searches cases (title, reference, court/ECCMIS number, parties), contracts and documents, with Ctrl K / ⌘K from anywhere, arrow keys and Enter. On phones it's a search icon. It only returns what that person could open. It's hidden for Superadmin.
- **On phones, a grey shadow strip sat on the right edge of every page**, from closed side panels, whose fields were also still reachable with Tab. Closed panels are now `invisible`.
- **Activity tab:** now includes tasks, deadlines and hearings, and labels edits, source-link changes and deletion instead of showing raw action codes.

**`e2e/case-audit.spec.ts`** creates three throwaway lawyers and one case with **every intake field filled**, then checks:

- Bad input is refused: a decimal amount, and a `javascript:` ECCMIS link.
- The review step reads back every value.
- The case page shows every value.
- The database holds exactly what was entered (with `E2E_DATABASE_URL`):
  - each column, with dates stored as days and the reported time stored as UTC
  - the Lead/Support assignments, both party rows, both calendar deadlines (end of day Kampala), the first note and the stage history
  - the document's SHA-256 matching the original, with the file on disk not readable as plaintext (`E2E_STORAGE_DIR`)
  - the audit rows
- An edit shows up on the page, in the database and as a before/after audit row.
- The case is found by court number, ECCMIS number, party name, value range and Ctrl K.
- The lead lawyer can edit it, but can't change the team or confidentiality.
- After it's made Highly Confidential, a lawyer not on it can't find it, open it, download its file, or see its deadline on the calendar.
- Reassigning the lead moves access with it, and the history is kept.

It removes everything it created afterwards. `cleanupE2E` was also fixed: with more than one leftover test lawyer it waited on the wrong row.

Also logged here from 2026-11-26/27 (previously unrecorded):

- **Voice notes play inline with a real waveform** (decoded from the audio, filling in as it plays, click or arrow keys to seek). Recording shows a live level meter and timer. The note above that "there is no voice-note waveform" is out of date.
- **Reminders on Vercel:** pg-boss can't run inside serverless functions. `/api/jobs/tick` (Bearer `CRON_SECRET`) runs the due jobs instead. It's called every 5 minutes by `.github/workflows/jobs-tick.yml`, with a daily Vercel cron as a backup. `JOBS_ENABLED=false` is set on Vercel.
- **E2E runs always clean up** (an `afterAll` removes every "E2E …" matter and lawyer, pass or fail), and they retry the live site's occasional aborted navigation.

Verified: `tsc`, `eslint` and `vitest` (98 tests, 7 new) all clean. Full Playwright suite: **35 passed** locally and **33 passed live** (civil-aviation.vercel.app, after deploying `75aacec`), 0 failed. The live skips are by design: the database-row checks (no live DB URL in tests), the seeded-lawyer page sweep, the real jobs tick (needs `E2E_CRON_SECRET`) and the one-off cleanup. Test data was removed after both runs.

## E2E suite now drives every feature, not just every page — and found 3 real bugs (2026-11-25)

- **The lifecycle test now uses the features, not just opens the pages** (26 tests). Admin assigns the test lawyer a task, adds a deadline (case menu) and a timeline event, checks the deadline on the calendar and in the `.ics` feed, uploads a PDF and previews and downloads it (and confirms a signed-out request for the same link is refused), posts in the case discussion with an attached file and a **recorded voice note** (Chrome runs with a fake microphone/camera), and **joins the case video call** (LiveKit room and control bar load). The lawyer then sees the notification badge, finds the task under Tasks and marks it done, sees the deadline on their calendar, opens the voice note and confirms it actually loads and decodes, opens the attachment, replies in the case, posts from the Chat Hub, and adds and removes a personal calendar entry. Everything is removed with the matter at the end.
- **Fixed: tasks and deadlines showed "Overdue" on the day they were due.** A date-only due date ("25 Nov") is stored as midnight UTC, which is already 03:00 in Kampala, and every badge compared it to the current time. So from 3am on its due date, a task turned red on the case, the Tasks page, the case catch-up panel and the dashboard counts, while the reminder emails (which compare by Kampala calendar day) said "due today". Everything now uses one rule (`isOverdue` / `overdueCutoff` in `src/lib/time.ts`): overdue once its Kampala day has ended.
- **Fixed: deadlines and tasks showed as "2:00am"/"3:00am" items on the calendar and in subscribed phone calendars.** For the same reason as above. They're now all-day items on their date, in the app and as `DTSTART;VALUE=DATE` in the `.ics` feed.
- **Fixed: Lawyers couldn't add personal calendar entries ("Invalid input").** The "For" picker is Admin-only, so on a Lawyer's form that field is missing, `FormData.get()` returns `null`, and the shared optional-field rule only accepted absent or blank values. The rule (copied in the calendar, case-detail, contract, matter and organisation validators) now treats `null` as empty, which also covers any other form that hides a field by role.
- Not built, so not tested: there is no **voice-note waveform**. A voice note shows as a chip with a mic icon and plays in the standard audio player.
- Local runs need either a reachable ClamAV or the documented dev bypass: the `prod-noscan` entry in `.claude/launch.json` runs the production build with `REQUIRE_VIRUS_SCAN=false`. With scanning on and no scanner, uploads are correctly refused ("Couldn't scan this file").

## End-to-end test suite; production deploys now migrate the database (2026-11-25)

- **New Playwright suite** (`e2e/`, `npm run test:e2e`; `E2E_BASE_URL=https://… npm run test:e2e` for the live site). Uses the Chrome already installed on the machine, so no browser download. 21 tests: sign-in (success per role, wrong password, signed-out redirect, forgot-password), every page for Admin / Lawyer / Superadmin with no error boundary, 404 or uncaught browser error, role permissions (Lawyer and Superadmin kept out of Admin pages, Admin kept out of `/superadmin`), a case page with all seven tabs, the `.ics` feed fetched with no cookie (and refused with a bad token), and one full lifecycle that creates and then removes its own records: Admin adds a lawyer → changes their email → opens a matter through all 9 intake steps with them as lead → writes a note → Superadmin sees it under People/Cases/Metrics and resets the lawyer's password → the lawyer signs in (through the forced password change where enforced) and sees the matter → Admin deletes the matter and the lawyer → the lawyer can no longer sign in. Test accounts use `@example.com` (reserved — no real mailbox gets the emails it triggers).
- **Fixed, found by the suite: the row "⋯" menu could close itself the instant it opened.** It closes on scroll so it can't drift away from its row, but a scroll event can arrive a frame *after* the click that opened it (the browser scrolling the button into view, a trackpad fling still coasting) with nothing having moved. It now closes only if its row actually moved.
- **Production deploys apply migrations** (`scripts/migrate-if-production.mjs`, a step in `npm run build`): `prisma migrate deploy` runs before `next build` when `VERCEL_ENV=production`, so code expecting a new column can't ship ahead of the database again (the cause of today's outage). Preview deploys skip it on purpose — they share the production `DATABASE_URL`, and an unmerged branch must never migrate it.
- Local dev: the local database had been created as `WIN1252`, which can't store characters some migrations use (e.g. "→"); recreated it as UTF-8 and reseeded. A `prod` entry in `.claude/launch.json` runs the production build locally (`next start`).

## Reconciled a 2-week branch divergence after the production incident (2026-11-25)

This local checkout had drifted 3 commits behind `origin/main` (`job_runner`, `security_alerts`, `invites` — see the incident entry below) without anyone realizing, and had independently built a second, parallel reminders/jobs system (`ReminderDispatch`, `src/lib/reminders.ts`, a Vercel-Cron-triggered `/api/cron/reminders`) duplicating what those commits already shipped (`ReminderLog`, `src/lib/jobs`, pg-boss). Fast-forwarded local `main` to `origin/main`, then dropped the entire duplicate reminders implementation in favor of the one already live — including its migration, `vercel.json`'s cron entry, and `CRON_SECRET` (no longer needed). Everything else from the 2026-11-12 session was reapplied on top of the real `main`, file by file, keeping both sides' logic where they touched the same file (`login/actions.ts`'s retry + the new lockout/security-alert handling; `mailer.ts`'s two new functions + the existing invite/digest ones; the Profile page's new email-change row + the existing notification-preferences UI). `auth.ts` kept the upstream version as-is — the only difference was a pure refactor with no functional change.

Verified: clean `tsc`/`eslint`/`vitest` (85 tests) on the reconciled tree.

## Production incident: every login failed, "Sign-in is temporarily unavailable" (2026-11-25)

**Root cause**: three commits (`job_runner`, `security_alerts`, `invites` — a different, already-built reminders/job-runner system, pg-boss based) were pushed straight to `origin/main` and auto-deployed by Vercel at some point after this session's previous work, without this local checkout ever being told about them (`git fetch` showed local `main` 3 commits behind). Their migration was never applied to the production database — Vercel's build script is `prisma generate && next build`, with no `prisma migrate deploy` step — so the newly-deployed Prisma Client expected a `User.welcomeDismissedAt` column that didn't exist yet (`P2022`). Every query touching `User` failed, which `loginAction` catches and shows as a generic "temporarily unavailable" — so this looked like a DB connectivity problem but wasn't one.

**Also found along the way**: `vercel.env` (this repo's reference copy of production env vars) had been wrong for an unknown stretch of time — a different, unused Neon project entirely (wrong host, wrong region, wrong password) and a placeholder `APP_URL`. Confirmed via `vercel env pull` against the real linked project and corrected both values; treat Vercel's dashboard as the source of truth over this file going forward, not the reverse.

**Fix**: pulled the 3 missing migration files from `origin/main` and ran `prisma migrate deploy` directly against the real production database (confirmed via `vercel env pull`, not the stale reference file). Verified live immediately after: a wrong-password sign-in attempt now returns the normal "Incorrect email or password" instead of the database error.

**Follow-up** (see the entry above): the local/remote divergence this surfaced, including the duplicate reminders system, has since been reconciled.

## Fixed: case submission crashed on any real document ("Body exceeded 1 MB limit") (2026-11-12)

Next.js caps a Server Action's request body at 1MB by default — document uploads validate against `MAX_UPLOAD_BYTES` (25MB, `lib/validation/document.ts`) but were hitting that much lower transport-level cap first, crashing with a cryptic runtime error on any real document (even a small scanned PDF). Set `experimental.serverActions.bodySizeLimit` to `26mb` in `next.config.ts` (25MB plus headroom for multipart overhead, per Next's own docs) — a global setting, so it also fixes the same latent issue for contract document uploads, which validate against the same constant.

Verified live: went through the full 9-step case intake wizard, attached a 2MB test file, and submitted — the case was created and the upload reached the real scan step (failing only because ClamAV isn't running locally, an unrelated known dev-environment gap) instead of crashing on body size. Lint, typecheck and the full test suite (70 tests) still pass.

## Google Calendar subscription: fixed a timezone bug and a routing bug (2026-11-12)

- **Routing bug**: `proxy.ts`'s blanket "every `/api/*` route needs a session cookie" check was silently 307-redirecting the `.ics` calendar feed to `/login` — since an external calendar app never carries a session cookie, by design. This means the "subscribe to Google Calendar" feature had likely never worked for a real external caller, only for a logged-in browser tab making the request with cookies attached. Added it to a short allowlist of routes that authenticate themselves (an `icsToken` query param, here).
- **Timezone bug**: the `ics` library defaults `startInputType`/`endInputType` to `"local"` (the server process's own timezone) when not set explicitly — the feed's times were only ever correct by accident, because Vercel's servers happen to run in UTC. Now pinned to `"utc"` explicitly.
- Also added calendar branding (`calName`, `productId`) and a `Cache-Control`/`X-PUBLISHED-TTL` hint, and the Calendar page's subscribe button now shows clear step-by-step instructions for Google Calendar and Outlook/Apple instead of just a raw URL.

Verified live: the `.ics` feed fetched with a bare `curl` (no cookies) now returns real calendar data instead of a login redirect.

## Fixed: changing an email silently reset the password right after (2026-11-12)

Reported live: set a custom password for an Admin, then changed their email — logging in with the new password failed with "Incorrect email or password". Root cause: `updateAdminEmail`/`updateUserEmail` always ended by calling `sendAdminInvite`/`sendInvite` to give the person "a way back in" at the new address. In this dev environment `DEMO_LOGIN_PASSWORD` is set, so that call's demo-mode branch unconditionally overwrote the account's password with the shared demo password — clobbering whatever password had just been set, including seconds earlier by the new "reset password" feature. (In production, with no demo password set, this specific overwrite can't happen — the real branch only *sends a reset link*, it never touches the existing hash — but the underlying assumption, that an email change always means the account needs a fresh credential, was still wrong.)

Fix: both actions now check whether the account already has a credential (`Account` row) before re-inviting. An account that already has a password keeps it — email changes alone never touch it. The invite/reset-link step only fires for a still-pending, never-activated account.

Verified live: set a custom password for Head of Legal, then changed their email — signed in immediately afterward with the new email and that same custom password, first try.

## Notification emails are best-effort, not crash-on-failure (2026-11-12)

Reported live: changing an email or resetting a password from the new People page crashed with a Next.js runtime error (`connect ECONNREFUSED 127.0.0.1:1026` — Mailpit/Docker not running locally). The real bug wasn't the missing local mail server; it's that every notification email that follows an *already-committed* mutation (invite sent, "your email/password was changed") was `await`ed directly, so a mail outage turned a successful action into a hard crash. New `sendBestEffort()` in `mailer.ts` wraps exactly those sends — catches and logs instead of throwing — applied everywhere that pattern existed: `sendInvite` (createLawyer, resendInvite, inviteAdmin, and the email-change paths' re-invite step) and the email/password-changed notices in `users/actions.ts`, `superadmin/actions.ts`, `profile/actions.ts`. Deliberately **not** applied to a mail send someone is actively waiting on as their only feedback (Better Auth's own reset-password flow, the invite link itself) — that should still surface a failure.

Verified live: changed an Admin's email and reset a Lawyer's password from the People page with Mailpit still down — both now return success (200, toast shown, table updates) instead of crashing, with the failure logged server-side instead.

## Superadmin sidebar: People / Cases / Metrics, read-only (2026-11-12)

The multi-tenant scaffolding (Organisation, invite-an-Admin) is real but this product runs for one organisation only — **PROJECT_SPEC §4 revised** to say so plainly, and the Superadmin sidebar now reflects that reality instead of just "Organisations": three new read-only pages, each resolving "the" organisation directly via a new `theOrganization()` helper (`superadmin/the-org.ts`) rather than making Superadmin pick one first.

- **People** (`superadmin/people/`) — every Admin and Lawyer, name/email/role/status/last-signed-in. The only actions here are the recovery ones: change an Admin's email (existing), and a newly **generalised** password reset that now covers Lawyers too — `setAdminPassword` renamed to `resetUserPassword`, role check widened from "must be ADMIN" to "ADMIN or LAWYER". Framed as exceptional, not routine: a visible warning box ("Special case only — the Admin should normally handle this") on the Lawyer path, since day-to-day password resets stay the Admin's job within their own organisation.
- **Cases** (`superadmin/cases/`) — every matter, read-only table (reference, category, stage, priority, lead, status). No links into individual case pages — Superadmin's `organizationId` is `null` by design, so those pages would just 404; this stays visibility-only, deliberately not reopening per-case access control (chat, documents, etc.).
- **Metrics** (`superadmin/metrics/`) — reuses the real `loadDashboard()` the Admin/Lawyer dashboard already runs (same KPIs, stage/risk breakdown, attention & deadline lists), rendered without any of the dashboard's own links.

Also fixed a latent nav bug this surfaced: `titleFor()` and the sidebar's active-link highlighting both used first-match / independent prefix checks, so a sub-path like `/superadmin/people` would resolve to or also highlight the shorter `/superadmin` entry. Both now pick the *longest* matching href.

Verified live: all three pages render real seeded data under the correctly-highlighted sidebar item; reset a Lawyer's password end-to-end (DB hash updated, `mustChangePassword: true`, sessions revoked, audit row) — confirming the widened role check actually works, not just type-checks; the existing Organisations page and its email/password dialogs still work after the rename.

## Profile page: self-service email change (2026-11-12)

Added a new `updateMyEmail` action (`profile/actions.ts`) and an `EmailRow` in the Security card — any signed-in user, including Superadmin, can now change their own sign-in email. Unlike an administrator changing someone *else's* email, no reset link is sent here: the person already knows their own password, so they just sign back in at the new address. Still revokes every session (this one included) and emails the old address a notice, same trust level as the other email-change paths added today.

Verified live as the seeded Admin: changed email via the Profile page, confirmed the database updated and reverted the test value back afterwards.

## Superadmin can set a new password for an Admin (2026-11-12)

No one can ever see an existing password — it's a one-way hash (`src/lib/auth.ts`), by design, even for Superadmin — but a new `resetUserPassword` action (`superadmin/actions.ts`) lets Superadmin set a *new* one directly for an org's Admin (or, per the People page above, any Lawyer too): the recovery path for when email isn't working either. Forces `mustChangePassword` and revokes sessions, same trust level as the email-change feature above; shares the new `setUserPassword` helper (`demo-login.ts`) with the existing demo-password flow, and the same `minPasswordLength()` policy Better Auth itself enforces.

Verified live: set a new password for Head of Legal, confirmed in the database (hash updated, `mustChangePassword: true`, sessions dropped to 0, audit row written), then signed in with the new password and landed on the forced "Change your password" screen as expected.

## Admin/Superadmin can change a locked-out user's email (2026-11-12)

No schema change. Email was previously editable nowhere — Admin could fix a lawyer's/Admin's name/phone/title but not their sign-in email, and Superadmin had no way to fix an Admin at all. New `updateUserEmail` action (`users/actions.ts`) lets an Admin change the email of anyone in their organisation (Admin or Lawyer) from the user detail page; new `updateAdminEmail` action (`superadmin/actions.ts`) lets Superadmin do the same for an Admin specifically — its escape hatch when an org's only Admin is locked out. Both: reject a conflicting email, set `emailVerified: false`, revoke every session (same trust level as a password reset), write a `user.email.change` audit row, email the **old** address a security notice (new `sendEmailChangedEmail` in `mailer.ts`), and send the **new** address the same reset-password link used for invites — no self-service email change exists for others, this is an administrator action only.

Verified live: changed a lawyer's email via Admin's Users page — DB row updated, audit row written, sessions dropped to 0; the Superadmin → Organisation → "Change email" dialog opens pre-filled and wired to the same pattern for an Admin account.

Also created the platform Superadmin on the live production database (`scripts/bootstrap-superadmin.ts`, a new self-contained one-off separate from `prisma/seed.ts`'s demo data) — `mustChangePassword: true`, so it's forced to change on first real sign-in and can always use "Forgot password" for a reset link.

## Invitations: one working link, visible status, welcome card (2026-11-08)

Closes the gaps in the real invite-link flow (FLOWS §3). With `DEMO_LOGIN_PASSWORD` set, invites still email the shared prototype password exactly as before.
- **One link per person.** Every new link (invite, resend, Excel import, Superadmin → Admin, "forgot password") retires that person's earlier ones, so a resend really replaces the old link. Deactivating, deleting or rolling back an import cancels pending links. "Forgot password" for a deactivated or deleted account sends nothing (the page still shows the same confirmation).
- **The right email.** Someone who hasn't set a password yet gets "You've been invited to CAA Legal"; everyone else gets the new "Reset your CAA Legal password". Before, a long-standing user who forgot their password was told they'd "been invited". The "password changed" warning is no longer sent when someone picks their *first* password.
- **Invite status for Admins.** Users (list, detail, filters, Excel/PDF export) shows **Invited** with "Sent 2 days ago · expires in 1 day", or **Invite expired** in red, with "Last sent … ago" when the expired link has been opened. New filter "Invite expired". "Active" now means "has set a password" (it used to include people still invited). Resend is refused once someone has a password, and is the primary button when the invite has expired. A Superadmin sees the same status and Resend for an organisation's Admins.
- **Activation page.** It now says "Welcome, <name>" for a first-time person and "Choose a new password" for a reset, and the activity log tells "Invite accepted" apart from "Password reset by email link".
- **Welcome card** (FLOWS §3 step 3) on the dashboard after first sign-in. Lawyers see: your matters will appear here, your calendar fills automatically, turn on email digests (marked done if it's already on). Admins see: invite your lawyers, open the first matter, digests. **Got it** closes it for good (audited).
- **One sending path:** `src/lib/invites.ts` replaces three copies of the same code. Link queries live in `src/lib/password-links.ts`; the status rules are pure in `src/lib/invite-status.ts` (unit-tested).
- **Fix found along the way:** rolling back an import batch didn't check the batch belonged to your organisation.
- **Migration** `invites`: adds `User.welcomeDismissedAt`; backfills it for everyone who has already signed in (so only new people see the card); removes duplicate older links. The seed marks seeded accounts as already welcomed.

**Tests:** `invite-status.test.ts` (8); 85 tests total.

**End to end on a production build with the demo password off (35 checks):**
- Add a lawyer → invite email → Users shows Invited with sent/expiry times.
- Resend → new link, old link refused, one link in the database.
- Expire it → "Invite expired" in red; the filters sort them correctly; the expired link is refused; the detail page says when it was last sent.
- "Forgot password" before activating → invite wording, and the previous link stops working.
- Activate → "Welcome, <name>" → set up the emailed sign-in code → dashboard with the welcome card. No "password changed" email. "Got it" persists across reloads; the person shows as Active, and Resend is gone.
- "Forgot password" when active → reset email and wording; a real reset still sends the "password changed" warning.
- Deactivating cancels a pending link, and "Forgot password" then sends nothing.
- Superadmin invites an Admin → Invited with Resend → the resend leaves one link; an Admin with a password shows Active.
- Every step is audited.

## Suspicious-activity alerts: unusual downloads and failed sign-ins (2026-11-07)

The last missing piece of Phase 8 (spec §5.9, FLOWS §15).
- **Unusual downloads:** every time a file is served, `checkMassDownload` (`src/lib/security/activity.ts`) counts how many *different* files that person opened, downloaded or printed in the recent window. The count covers case documents, contract documents and chat attachments; re-opening the same file doesn't count again.
  - At the limit, the Admins of the person's own organisation get a bell entry and an email linking to the user's page, once per window.
  - **Auto-lock** (off by default) deactivates the account and signs it out everywhere, exactly like the Admin's Deactivate button, and refuses the request that crossed the limit. It applies to lawyers only; an Admin is never locked automatically, so nobody is left unable to unlock accounts.
  - If the check itself fails, the download still works and the error is logged.
- **Failed sign-ins:** the existing lockout (5 wrong passwords → 15 minutes) now alerts through the normal notification path, as a bell entry and an email. **Bug fixed:** the old lockout email went to every Admin on the platform, across organisations. It now goes only to the locked person's own organisation's Admins. The one-off `sendAccountLockedEmail` template is removed.
- **Settings → Security (new tab, Admin only):** the file limit and window (default 50 in 10 minutes, stored as Admin data in the `security.massDownload` setting, validated with zod), the auto-lock switch, and a note on the sign-in lockout. Saving is audited (`setting.security.massDownload.update`), and each alert writes `security.massDownload.alert` / `.locked`.
- **Data migration** `security_alerts` (no schema change): `SUSPICIOUS_ACTIVITY` now also shows in the bell, and the default policy row is inserted. The seed matches.

**Tests:** unit tests for the policy (`security/policy.test.ts`); 77 tests total.

**Logic checks against the dev database (12):**
- 49 files → no alert; the 50th → the Admin is told, and the person themself isn't.
- Repeat or extra files in the same window → no second alert.
- Auto-lock on → a lawyer is deactivated and signed out, and the alert says so. An Admin over the limit is not locked.
- The failed-sign-in alert reaches the bell, and both kinds of alert are audited.

**End to end on a production build:**
- With the limit at 5, real downloads were served until the 5th different file, which was refused. The lawyer was signed out at once and deactivated, and the Admin's bell showed the security alert.
- Settings → Security showed the saved values, refused 3 files, and saved and audited a change.
- 5 wrong passwords locked the account, and the alert reached only that organisation's Admin, in the bell and by email.

## Profile & preferences page: digest and notification mutes (2026-11-07)

`/profile` was a placeholder. It is now a real page:
- **Account:** name, email, role, title, department, phone, practising certificate and its expiry. These are read-only; the Head of Legal edits them on the user's record.
- **Security:** when the password was last changed, with a link to change it; whether two-step sign-in is on; and the last sign-in.
- **Notifications:** the daily digest switch, and an in-app / email switch for every type a person may mute. Hearings, deadlines, outcome-missing and security alerts are listed under "Always on" with a lock, not a switch (spec §5.9). A type that is never sent on a channel shows "—". The chat-email delay shows as a note ("only sent if you still haven't read it after 10 minutes"), read from the `CHAT_UNREAD_EMAIL` rule. Lawyers don't see the Admin-only security-alert row.

The page has two new server actions in `profile/actions.ts`, `setNotificationPreference` and `setDigestEnabled`:
- They are validated with zod (`lib/validation/profile.ts`).
- The user always comes from the session, so nobody can change another person's settings.
- They refuse to mute an "always on" type, or a channel the type doesn't use.
- Each change writes an audit row (`user.notificationPreference.update`, `user.digest.update`).

There is a new `components/ui/switch.tsx` (an accessible `role="switch"`, with no animation under reduced motion), plus a loading skeleton. No schema change. The job runner and `notify()` already read these settings.

**Verified in a browser (12 checks):** details and security shown; the digest switch saves; an in-app-only type has no email switch; muting a type in the app, or muting only mention emails, saves exactly that; the state survives a reload; each change is audited; and an Admin sees the security-alert row that a lawyer doesn't. Directly against `notify()`: muted mention emails keep the bell entry but schedule no email; both channels muted sends nothing; and an always-on type ignores even a mute row written straight to the database.

**Not in this change:** choosing light or dark theme. The app is still pinned to light, and dark mode hasn't been checked screen by screen yet.

## Notifications: the job runner — reminders, digest, unread-chat emails (2026-11-07)

Phase 8's missing half. Until now the app only reacted to clicks, so nothing was sent when time passed. A job runner now checks once a minute and sends what is due. **New dependency:** `pg-boss@12.38.0` (pinned; npm also moved `pg` 8.23.0 → 8.23.1 and three `pg-*` helpers by a patch version). **Schema change** (migration `job_runner`):
- `ReminderLog`: one row per reminder sent, so nothing is sent twice.
- `Notification.emailDueAt`: when a deferred chat email falls due.
- `NotificationRule.offsetUnit`: DAYS or MINUTES.

The migration also adds the `CHAT_UNREAD_EMAIL` rule (10 minutes), adds an overdue offset (-1) to `DEADLINE_REMINDER`, and lets `CASE_MESSAGE` / `MESSAGE_REPLY` email (deferred). The seed matches.

- **Where it runs:** inside the Next.js server, started by `src/instrumentation.ts` → `src/lib/jobs/scheduler.ts`. pg-boss keeps its schedule in Postgres (schema `pgboss`), so with one instance or several, each minute's run happens once, and runs never overlap. Nothing extra to deploy. `JOBS_ENABLED=false` switches a process off.
- **What it sends.** Every schedule comes from Admin Settings → Reminders and works in Kampala calendar days, from 7:00 AM.
  - **Hearings, mentions, mediation and judgment dates:** to the entry's assignee and the case team (7 days, 1 day, morning of). A date added late gets the stage it has reached ("in 2 days"), not the ones it skipped.
  - **Deadlines and tasks:** 7/3/1 days, due today, and overdue. The Admin is also told when a deadline is overdue.
  - **Hearing passed with no outcome:** the lead lawyer after 1 day, then the Admin as well after 3.
  - **Practising certificate expiring:** the lawyer and the Admin.
  - **Case inactive 30+ days:** the lead lawyer and the Admin, as one combined notice per person per run, not one per case.
  - **The 7:00 AM "Your day" email** for users with the digest on: today's sittings, deadlines and tasks due or overdue, and unread chat. Nothing is sent on an empty day, and nothing after noon.
  - **Chat emails:** sent only if the notification *and* the conversation are still unread after the `CHAT_UNREAD_EMAIL` delay (FLOWS §10, "avoid spam"). @mentions used to email at once; they now wait too.
- **No flood at go-live:** dates that fell before reminders were first switched on (stored once as the `jobs.remindersStartedAt` setting) are treated as history. A moved hearing re-arms its reminders for the new date. Each run that sends something writes one `jobs.run` audit row.
- **Email safety fix:** notification emails inserted the message as raw HTML. Chat text typed by users now reaches email, so subject and message are escaped. The "Open" button also used a relative link that did nothing in a mail client; it now uses the full `APP_URL` address.
- Settings → Reminders shows minutes ("10 min") and after-offsets ("1d after"). The bell has labels for "No recent activity" and "Certificate expiring".
- **Not in this change:** the suspicious-activity alert, and the Profile screen for muting types and turning the digest on (`/profile` is still a placeholder).

**Tests:** unit tests for the date logic (`jobs/due.test.ts`); 72 tests total.

**Verified live against the dev database and Mailpit (24 checks):**
- Each reminder type reached exactly the right people with the right wording.
- A hearing 20 days out and one from before go-live sent nothing, and a second run sent nothing new.
- A chat mention past its delay was emailed. Ones read in the bell or in the thread were not.
- A fresh chat notification wasn't emailed at once; its email was due in 10 minutes.
- Chat text arrived escaped, with a full link.
- The digest listed today's items and left out tomorrow's.
- Each run wrote one audit row.

**Production build check:** a production build (`next build`, standalone server) started the runner on boot, registered the schedule and completed its first scheduled run.

**Operational note:** restart the dev server after pulling this. It needs the new Prisma client, and the instrumentation hook only runs at server start.

## Lint is fully clean: image preview uses next/image (2026-11-07)

The last lint warning (`<img>` in the file preview) is gone. The preview now uses `next/image` with `unoptimized`, on purpose: these are private case files served by the permission-checked download route, and Next's image optimizer would fetch them server-side without the user's session and cache resized copies on disk, bypassing the permission check and access log. Sizing is unchanged (natural size, capped to the window — checked with a small and a large image). Full `eslint` now reports nothing.

## Contracts list: the whole row is clickable (2026-11-07)

Client feedback: clicking a contract in the Contracts list "did nothing". Only the title text was a link, yet the whole row highlighted on hover, so it looked clickable. New `ClickableRow` (`components/app/clickable-row.tsx`) opens the contract when you click anywhere on the row; links and buttons inside it keep their own behaviour, the title link stays for keyboard / middle-click / new tab, and selecting text doesn't trigger it. Verified in a browser: clicking a non-title cell opens the contract, the title link still works, and the Matters list already behaved correctly.

## Department channel — step 4 of the chat pass (2026-11-07)

The org-wide department chat from PROJECT_SPEC §5.14 / the 2026-09-30 decision now exists: a **Department chat** conversation at the top of the Chat hub, separate from each case's own thread. **Schema change** (migration `department_channel`): `GroupMessage` gains `organizationId` (backfilled for the existing welcome message), `editedAt`, `replyToId`, `deletedAt`/`deletedById`; its unused placeholder columns `attachmentName` / `attachmentUrl` / `voiceNoteUrl` (raw file URLs, against the never-expose-storage-URLs rule) are dropped; new `GroupChatRead` per-user read marker.

- **Who:** every Admin and lawyer in the organisation can read and post; nobody else — not another organisation, not a Superadmin. The live stream, every action and the page all check this on the server.
- **What it does:** live updates, @mention of anyone in the organisation, reply with a quote, edit your own message for 15 minutes (`(edited)`), delete (author for 15 minutes, Admin any time; soft delete), load-earlier paging, search, unread badge on its list entry and the sidebar chip, and a "New messages" divider. Every post / edit / delete is audited (`groupMessage.*`).
- **Notifications are deliberately quieter than case chats:** only an @mention or a reply makes a bell entry; everyone else gets a silent live ping that just raises the unread badge, so 30 colleagues don't each get a bell entry per message. No file or voice attachments, no pinning, in this first version.
- **One thread engine for both:** the thread and composer hooks now take a small `ThreadApi` adapter (`thread-api.ts`: post / edit / delete / load earlier / mark read / stream URL), so case threads and the department channel run the same code. The three SSE routes share `lib/sse.ts`, and the per-user live bus now carries named events (`notification`, `chat-activity`).
- Also removed the unused `lib/validation/group-chat.ts`.

Unit tests added for the channel key, department links and mention parsing (62 tests total). Verified live with two real sessions (22 checks): the stream refuses signed-out requests; a plain message raises the sidebar chip and the list badge live with **no** bell entry; opening the channel shows the divider and clears both badges; live delivery while viewing is quiet; an @mention makes a bell entry naming the department chat and raises the chip once (not twice); a reply carries its quote and notifies the replied-to person; edit shows (edited) live; an Admin cannot edit but can delete another person's message; and post / edit / delete each wrote an audit row. The case-chat suites (paging, mentions, delete rule, read-only, two-user live, unread / reply / edit) still pass after the thread code was generalised.

**Video calls verified (LiveKit configured in .env):** two sessions joined the same case room, each saw both participants, and leaving closed the panel (headless browser with fake camera/microphone).

Operational note: restart the dev server after pulling this (new Prisma client, as with the previous migration).

## Chat features — step 3 of the chat pass: unread, notifications, edit, reply (2026-11-07)

The case chat now covers the rest of FLOWS §10. **Schema change** (migration `chat_unread_edit_reply`, additive): `MatterMessage.editedAt`, `MatterMessage.replyToId` (self-relation, SetNull) and a new `MatterChatRead(userId, matterId, lastReadAt)`. Seed adds the `CASE_MESSAGE` and `MESSAGE_REPLY` notification rules (in-app only).

- **Unread tracking.** Each conversation in the Chat hub shows an unread badge (and a bold title); the sidebar "Chat" item shows the total; opening a thread inserts a **New messages** divider before the first message you haven't read and scrolls to it. Reading is recorded when you open a thread and as messages arrive while you are looking at it. Counts update live — including for conversations you don't have open — and the sidebar chip updates while you're anywhere in the app. With no read marker yet, "read" means "up to when you could first see this chat" (your assignment date, or an Admin's account creation), so joining a case doesn't flood you with history.
- **Notifications for ordinary messages.** Everyone who can open the chat (assigned lawyers + Admins) now hears about a new message — once, in the most specific way: @mentioned → "mentioned you"; replied to → "replied to you"; otherwise a quiet "New message". Repeated messages **collapse into one bell entry** ("N new messages in …") instead of stacking, and the entry is cleared when you open that thread. No toast, wiggle or unread bump for the chat you are already reading. Opening a thread also clears its bell entries. The spec's "email only if unread after 10 minutes" is **still not built** — it needs the background job runner (PROJECT_SPEC §12 Phase 8).
- **Edit.** Authors can edit their own message for 15 minutes (pencil on hover; Enter saves, Esc cancels); it shows **(edited)** and updates live for everyone. Mentions are re-derived from the new text and only newly mentioned people are notified; the before/after text is audited (`message.edit`). Admins can delete any message but cannot edit someone else's. Closed matters are read-only. Limitation: you can keep or remove existing @mentions while editing but not add new ones from the autocomplete (send a new message for that).
- **Reply in thread.** A Reply button on each message puts a "Replying to …" bar over the box; the reply is shown with a quote of the original, and clicking the quote jumps to it (or says to load earlier messages). The quote carries its own short snippet, so it works for messages not currently loaded, and shows "Original message deleted" rather than leaking deleted text.
- **Fixes found along the way.** The bell's badge could double-count a notification that was updated live (now re-synced from the server). The Chat hub's conversation preview kept showing a deleted message until reload (it now follows the thread). The 📎 emoji in the conversation preview is now an icon.

Verified live with two real sessions (20 checks): sidebar chip and bell collapse while elsewhere in the app, the divider's position and scroll, badge clearing, reply bar + quote + "replied to you" notification, edit visible live with "(edited)" and no Edit button for other people, preview fallback after a delete, live unread badge on a conversation that isn't open, and quiet behaviour for the chat being read. The earlier paging / mention / delete-rule / read-only / two-user live suites still pass. Unit tests added for the edit rule, the first-unread logic, thread search and mention serialisation.

Operational note: after this migration a running dev server must be restarted — it keeps the old Prisma client alive across reloads and the chat pages error until it is.

## Chat code split into shared pieces — step 2 of the chat pass (2026-11-07)

Pure refactor: `chat-hub.tsx` (1,423 lines) and `discussion-tab.tsx` (790) were near-copies of each other, so every fix had to be made twice. Their logic is now shared; the largest chat file is 207 lines. No schema changes and no visual changes.

- **Shared (`src/components/app/chat/`):** `use-case-thread` (message list, live updates, paging that keeps your place, auto-scroll, the one-off notification highlight, pin/delete), `use-message-composer` (textarea, @mention autocomplete, files, linked documents, send), `use-case-chat-stream` (the SSE connection), plus `chat-utils`, `mention-text`, `attachment-chip`, `pending-attachments`, `thread-search-bar`, `thread-notices`. `mention-popover` and `attach-document-dialog` moved here from the case tabs folder.
- **Per-screen views stay separate** because the two screens genuinely look different (flat rows in a split pane vs bubbles in cards): the hub is `chat-hub` (which conversation is open) + `conversation-list`, `hub-header`, `hub-thread`, `hub-message-row`, `hub-composer`, `hub-pinned-drawer`; the tab is `discussion-tab` + `tab-message-bubble`, `tab-composer`, `pinned-banner`.
- **Hooks never return refs** (components own their DOM refs and pass elements in) — returning a ref from a hook makes React's lint rule reject every value the hook returns.
- **Small behaviour differences:** the hub now adds your own message immediately instead of waiting for the live event (same de-duplication the tab already had); one delete-confirmation wording instead of two; a conversation that fails to load now shows "Couldn't load this discussion · Try again" instead of leaving the previous case's messages under the new case's header; the client no longer sends a `mentionedUserIds` list (the server ignored it since step 1).

Verified: DOM snapshots of 8 UI states (hub default / search / pinned drawer / counsel popover / @-autocomplete, tab default / search / @-autocomplete) are identical before and after, element for element; the step-1 browser suite (11 checks) and a new two-user live suite (14 checks: switching conversations, live post / pin / delete between two real sessions, Discussion-tab send and delete, de-duplication) pass.

Found while testing, not changed here: after a message is deleted, the Chat hub's conversation-list preview still shows its text until reload (it only updates on new messages). To be fixed with the unread-count work, which reworks that list. The list preview also uses a 📎 emoji, against the icons-only rule.

## Chat hardening — step 1 of the chat pass (2026-11-07)

Correctness and security fixes to case chat, found in an audit against FLOWS §10. No schema changes.

- **Mentions are validated on the server.** The server now derives mentions from the message text (the client-supplied id list is ignored) and keeps only people who can actually open that chat — the matter's assigned lawyers plus the organisation's active Admins (`getMentionableUsers`). Before, any active user id was accepted, so a crafted request could notify a user in another organisation with this case's title, and mentioning an unassigned lawyer sent them a notification leading to a "forbidden" page. The @-autocomplete in the Chat page and the case Discussion tab uses the same list, so it no longer offers people who can't see the chat.
- **Delete rule matches the spec:** the author for 15 minutes, or an Admin at any time (moderation; still a soft delete with an audit row). Previously the author could delete at any time and any lead/support lawyer could delete anyone's message. The 15 minutes lives in one constant (`MESSAGE_EDIT_WINDOW_MINUTES`).
- **A closed matter's chat is read-only** (FLOWS §10 step 5): posting, pinning and deleting are refused by the server, and both screens replace the composer with a notice and hide the pin/delete buttons.
- **Pagination:** a thread loads the latest 50 messages plus every pinned message, with a "Load earlier messages" button for older history (the reader's place is kept). Deep links from notifications keep loading older pages until the target message is included. Search covers the messages loaded so far.
- **Less duplication:** one loader/serialiser (`src/lib/chat/messages.ts`) now backs the Chat page, the case Discussion tab, the stream payload and the chat server actions — previously four copies. Removed the unused legacy `postMessage` wrapper. Business rules are pure functions in `src/lib/chat/rules.ts` with tests.

Verified live in a real browser against 60 seeded temporary messages (removed afterwards): first page capped at 50, load-earlier fetched the rest and kept the reading position, the mention list excluded unassigned lawyers, no delete button on old messages but one on a fresh one, and a CLOSED matter showed the read-only notice with no composer or delete buttons.

## Real-time notifications + cleaner bell (2026-11-07)

Notifications now arrive live instead of on a 45-second poll, and no longer show raw mention markup.

- **Live push (SSE):** new `GET /api/notifications/stream` streams the signed-in user's own notifications. `notify()` publishes to a per-user in-process bus (`src/lib/notifications/event-bus.ts`, same pattern as the chat bus) right after the row is created and before the email send. The bell prepends the item, bumps the badge, plays a short bell animation (off under `prefers-reduced-motion`) and shows a toast when the panel is closed. Polling stays only as a 2-minute fallback, and the client re-syncs on every automatic reconnect. Streams close after 10 minutes so the browser reconnects and re-checks the session.
- **Bus limitation:** in-process, like chat — it only reaches connections on the same Node process. If notifications are ever published from another process (the unbuilt reminder job runner) or the app runs on several instances, swap the internals of `event-bus.ts` to Postgres LISTEN/NOTIFY (PROJECT_SPEC §4); its two exported functions stay the same.
- **Mention bug:** the bell showed `@[Agnes Nakato](user:cmw68…)` because the chat body was interpolated into the notification text unmodified (and cut at 120 chars first, which could split the token). New `src/lib/mentions.ts` resolves tokens to `@Name` before truncating; `notify()` also cleans every message/subject centrally, so emails and all other callers are covered, and the bell cleans rows saved before this fix.
- **Display:** rows now show a type label and icon (blue = activity, amber = due soon, red = needs attention), the case/contract reference as a chip, a two-line preview, a relative time and an unread dot, grouped Today / Earlier, with empty and error states. `NotificationItem` moved to `src/lib/notifications/item.ts` and gained `reference`. No schema changes.

- **Mentions open the Chat, not the case:** a mention used to link to the case's Discussion tab (`/cases/:id?tab=discussion#msg-…`), which neither opened the Chat page nor scrolled anywhere. It now links to `/chat?caseId=…&msg=…` (`src/lib/notifications/links.ts`); the Chat hub opens that thread, scrolls the message to the centre and tints it for a few seconds. Notifications saved with the old link are rewritten on read. The hub is now keyed on case + message, because navigating `/chat` → `/chat?caseId=…` from the bell previously kept the old thread (selection lives in client state).
- **Lint cleanup:** full `eslint` is now 0 errors (was 3 × `react-hooks/set-state-in-effect`: mention-index reset in `chat-hub.tsx` and `discussion-tab.tsx`, preview reset in `file-preview-modal.tsx` — now reset during render, and the preview fetch ignores stale responses). Removed unused imports/state, and configured a leading `_` as "deliberately unused" so `canUploadDocument`'s kept signature stops warning. One warning remains (`<img>` in the file preview, which loads through the permission-checked download route, so `next/image` doesn't fit).

Verified live in a real browser (signed in as a lawyer, notification created server-side without reloading): the bell updated in ~90 ms, the toast and panel rendered, and no raw token appeared. On the very first request after a dev-server restart the stream route has to compile, which can take several seconds — the bell catches up as soon as it connects.

## 2FA switched from authenticator app to emailed codes (2026-11-02)

The QR-code/authenticator-app (TOTP) setup was reportedly too fiddly for staff, so replaced it with Better Auth's built-in email-OTP method — a 6-digit code emailed at login, nothing to install. Scrapped, not kept alongside TOTP: backup codes, the QR step, and the "scan with Google Authenticator" copy are all gone.

- Setup (`/2fa/setup`): opens already having emailed the first code; enter it to finish. A "Resend code" link (30s cooldown) covers a missed or slow email. No password re-confirmation step — reaching this page already proves who you are, and entering a real code that only your inbox received is the proof the account is set up correctly.
- Login (`/2fa`): same shape — a code is emailed the moment the page loads, enter it to continue, resend available.
- `src/lib/auth.ts`'s `twoFactor()` plugin now configures `otpOptions.sendOTP` (new `sendTwoFactorCodeEmail` in `src/lib/mailer.ts`) instead of just `issuer`; the `qrcode` package is no longer a dependency.
- `REQUIRE_2FA` (still `false` in production) and the `twoFactorEnabled` gate in `authz.ts` are unchanged — this only changes *how* the code reaches the user, not when 2FA is enforced.

Verified live end-to-end against the real Mailpit inbox: set up 2FA on the seeded Admin account (code emailed, entered, confirmed), signed out, signed back in, got challenged at `/2fa`, and got in with the freshly emailed code.

## Voice messages in chat (2026-11-01)

A "record a voice note" mic button in both the case Discussion tab and the Chat Hub composer, next to the existing attach/link-document buttons. Click to start, click again to stop — it records through the browser's `MediaRecorder` API and drops straight into the same attachment pipeline a picked file already goes through (envelope encryption, ClamAV scan, permission-checked download route), so no new storage or permission code was needed. Added WebM/Ogg signature detection to the content-based file-type allow-list (`detectFileType`), since only PDF/Office/text/image signatures were recognised before. Clicking a voice note opens the existing file-preview modal with a real `<audio>` player, which also benefits any other audio attachment, not just recorded ones.

While tracing the chat models for this: the schema's `GroupMessage` model (the department-wide channel decided on 2026-09-30, with its own `voiceNoteUrl`/`attachmentUrl` columns already defined) is entirely unused — no action, route or component anywhere references it. `/chat` ("Chat Hub") is in fact just an aggregated view over the per-case Discussion threads (`MatterMessage`), not the separate org-wide channel the decision log describes. Flagged, not built — a materially bigger feature than voice notes and out of scope for this pass.

Verified live: recorded, sent, and played back a voice note in the case Discussion tab (real browser, fake audio device), confirmed the attachment chip, the preview modal's audio player, and the delete flow all work, then removed the test message.

## Parties editing wired back into the case page (2026-11-01)

Following up on the dead-code finding from the toast audit: added a "Manage parties" button next to the Parties section of the Overview panel (visible to Admin/Lead/Support, matching the existing edit-permission boundary for matter fields), opening a slide-over with the existing `PartiesTab` list — add, edit and remove, unchanged from how it was originally built. The underlying `addParty`/`updateParty`/`removeParty` Server Actions already had correct permission checks and audit logging; they just had no UI calling them. Verified live: added, then removed, a test party and confirmed the toast, the list, and a fresh page load all agreed.

## Toast + loading-state audit (2026-11-01)

Went through every component that calls a Server Action, checking each used the existing `withToast`/`useTransition` or `useActionState`/`SubmitButton` pattern (both already standard across the app from earlier work). Found one real gap: `party-form-dialog.tsx` showed its own inline error but never toasted success or failure — fixed to use `withToast` like every other form.

Also found, while tracing it: the "Add/edit party" dialog this fix lives in is **unreachable** — `PartiesTab`/`PartyFormDialog` aren't imported or rendered anywhere on the case page (parties are shown read-only in the Overview panel per the 2026-10-01 decision to fold them in there, but the add/edit UI was apparently never wired back up after that change). `addParty`/`updateParty` work correctly as Server Actions but nothing in the UI calls them. Left as-is pending a decision on where that UI should live — flagged, not fixed, since it's a feature gap rather than a toast/loader gap.

## Reports module completed — all 9 spec'd report types, plus CSV export (2026-11-01)

Spec §5.10 listed 9 ready-made reports; only 3 existed (Case register, Outcomes, Lawyer workload). Added the remaining 6 as new tabs on `/reports`, all sharing the existing filter bar and time-range filtering:
- **By status / category / court** — three drill-down bar charts; clicking a bar jumps to the Case register pre-filtered to that status/category/court (spec's "click a chart bar to drill into the matching cases"). Cases-by-lawyer was folded into the existing Lawyer workload tab rather than duplicated as a fourth chart.
- **Average duration** — average days to close per category (from closed matters) and average days spent per stage (from `MatterStage.enteredAt`/`exitedAt`, counting only stages a matter has already exited).
- **Financial exposure** — claimed-for-UCAA vs claimed-against-UCAA (split by `ucaaRole`, using `amountClaimed`) plus counter-claims (`amountAgainst`, previously tracked in the schema and seed data but never surfaced anywhere in the UI).
- **Upcoming hearings** — open `CalendarEntry` rows of kind HEARING with a future date, across all matters matching the current filters.
- **Overdue deadlines** — open calendar deadlines and open, undone tasks past their due date, merged into one list since both represent the same kind of miss.
- **Inactive cases** — open/on-hold matters with no activity in the last 30/60/90 days (selectable).

Also added CSV export alongside the existing Excel/PDF, for every tab. The export route was restructured so each tab builds one `{columns, rows}` shape that all three formats (CSV/XLSX/PDF) render from, instead of three separate per-tab branches — the 3 original tabs now go through the same path.

Verified live: logged in as Admin, loaded all 9 tabs and downloaded all 3 export formats for all 9 (27 downloads, all 200 OK with real data) — not just a code read.

## Real video calling in case Discussion (2026-11-01)

A "Start video call" button in both the case Discussion tab and the Chat Hub, backed by LiveKit Cloud — one room per matter, same permission boundary as case chat (assigned lawyers + Admin only, via `requireMatterChatAccess`). Every join is audit-logged.

Two real bugs found and fixed while building this, both would have blocked it outright:
- A sync helper function in a `"use server"` file broke the entire app build (every export in such a file must be async) — removed the unused function rather than work around it.
- The app's own `Permissions-Policy` header explicitly set `camera=(), microphone=()` everywhere, which would have silently blocked camera/mic access for every real browser regardless of what the user clicked "allow" on. Scoped it to `camera=(self), microphone=(self)` — still blocked for any embedding/third-party context, allowed for the app itself.

Verified with two real browser sessions joining the same matter's call simultaneously and exchanging live video — not just a connection test.

## New matters open with an admin welcome message (2026-11-01)

A case's Discussion tab started empty until someone posted. `createMatter` now posts "{Admin} opened this case." in the same transaction as case creation, so the thread always has a first line from the person who opened it.

## Email delivery verified; notify() no longer lies about it (2026-11-01)

Confirmed task-assignment emails were already sending correctly (my own first check hit a different project's local Mailpit instance by mistake — the real one showed both test emails had landed fine). Found a real gap while verifying: `notify()` set `emailedAt` based on intent to send, not on the send actually succeeding, and swallowed any SMTP error silently — a genuine failure would have left no trace anywhere. `emailedAt` now only gets set after `sendNotificationEmail` actually resolves; a failure is logged with the notification id, type and recipient instead of disappearing.

## Document storage fixed for production, real in-app notifications (2026-11-01)

### Fixed
- Document uploads didn't survive on production: storage wrote to the local filesystem, which Vercel's serverless functions can't persist to (read-only outside a per-invocation `/tmp` that isn't shared across instances). `src/lib/documents/storage.ts` now uses Vercel Blob (private access — never a bare public URL) when `BLOB_READ_WRITE_TOKEN` is set, local filesystem otherwise; none of its 6 callers needed to change. Verified with a real upload/download round-trip against both backends.

### Added
- A real notification bell — the icon existed but did nothing. `notify()` was already firing for task/case assignment, document uploads, stage changes and mentions, but only stored raw `payload` JSON, not the human-readable line it was already building for email. Added `message`/`url` columns to `Notification` (small backfilled migration) so the bell can show exactly what the email says. Unread badge, dropdown with per-type icons, click-to-read, mark-all-read. Verified live: assigned a task through the real UI, confirmed it landed on the recipient's own bell with the right message and link, confirmed clicking it marked it read.

## Organisation-scoping sweep, design pass, calendar features, and Reports (2026-10-25)

Finished the "page per page" organisation-scoping sweep promised in the multi-tenancy entry below, then moved on to a full visual cleanup pass and the first real build of a Phase-11 module (Reports).

### Fixed (security)
- Closed real cross-organisation gaps found while sweeping every query path: `deleteCase`/`deleteContract` and several document/note/party mutations skipped the organisation check entirely by calling `requireRole("ADMIN")` instead of the matter/contract-scoped guard; `updateNote`/`deleteNote`/`updateParty`/`removeParty` didn't verify the note/party actually belonged to the matter being edited; `users/actions.ts`'s five mutations (resend invite, update, (de)activate, sign-out, delete) didn't check the target user's organisation; the case-chat SSE stream and attachment-download routes used the unguarded `canAccessMatterChat` directly, letting any Admin read another organisation's case chat and download its files; `/documents`, `/tasks`, and `/calendar` listed data organisation-wide with no scoping at all; reassigning a matter/contract didn't verify the chosen lead/support lawyers belonged to the caller's organisation.
- Added `src/lib/org.ts` (`orgId()`) as the one fail-closed helper every list/filter query now goes through.

### Changed (design)
- Sidebar: grouped into short labelled sections, then (per follow-up) flattened again with wider spacing and no section labels; logo + org name now stack instead of sitting side-by-side (was truncating long names); collapse control is icon-only; fixed a real flexbox bug where a short viewport silently truncated the nav instead of scrolling it, then made that scrollbar invisible-but-functional per request.
- Dashboard, Contracts, and every other page's header: dropped every subtitle under a page title or card title app-wide — `PageHeader` no longer accepts a `description` prop at all, so this can't regress. KPI tiles pared down to label + number only.
- Dashboard and Contracts charts rebuilt as real bar charts (baseline, direct value label) instead of thin 1.5px progress lines, per the dataviz skill's guidance — risk-level breakdown kept as a stacked bar (the correct form for a 3-category part-to-whole split) rather than switched to a donut.
- New Matter wizard and New Contract form: removed the redundant eyebrow/title/description blocks repeated on every step, widened the field grid from 2 to 3 columns, trimmed verbose hint text.
- Contracts list: compacted the 9 stat tiles into one row and moved the breakdown charts below the table so the actual contract list is visible without scrolling.
- Calendar re-skinned onto the app's own design tokens (FullCalendar ships Bootstrap-flavoured defaults) — Google Calendar-style today badge, dot-style month events, filled week/day blocks; fixed a real bug where a long event title was hard-clipped mid-character instead of truncating with an ellipsis.

### Added
- Calendar: a personal entry can now link to a real matter and be assigned to another staff member by an Admin (shows on *their* calendar, not the creator's) — previously free-text only. Found and fixed a visibility leak this introduced (a matter-tagged personal entry would otherwise have broadcast to the whole department). Events are now coloured per kind using existing tokens instead of one blue for four different kinds.
- `/reports` (Admin): the first real build of Phase 11 — Case register, Outcomes, and Lawyer workload, sharing the same filters as the Matters list (date range + field, lawyer, category, status, search). Export to Excel or a branded PDF (CAA logo, confidential footer, generated-by/timestamp). Building this surfaced and fixed a PDFKit bug that crashed the whole dev server (an infinite page-creation loop from drawing the footer outside the page's margin box) and a column-overflow bug now guarded against for every future report.

## Multi-tenancy foundation: Superadmin, Organisation, white-label (2026-10-25)

Back on the phased build after the prototype detour. First step of making the database/backend real rather than demo-shaped: a platform layer above Admin, so organisations (CAA today, others later) can be provisioned and branded without touching code. The capability is real multi-tenancy; in practice CAA remains the only organisation.

### Added
- `Role.SUPERADMIN` — platform-level, belongs to no organisation, manages Organisations and their Admins.
- `Organization` model — name, logo, one accent colour ("just in case they want to change the logo"), `isActive`. `User.organizationId` (nullable — null only for Superadmin), `Matter.organizationId` and `Contract.organizationId` (both required) tag every piece of content to its organisation, foundational for later per-org isolation.
- `/superadmin` — organisation list + create; `/superadmin/[id]` — edit branding, list Admins, invite a new one. Invite reuses the same single-use-link mechanism an Admin already uses to invite a Lawyer (spec §4), one tier up.
- Sidebar and the login split-panel now read logo/name/colour from the signed-in user's organisation (or, pre-login, the one active organisation) instead of hard-coded CAA assets — the "white-label" half of this.
- A data migration created "Uganda Civil Aviation Authority" as organisation #1 and backfilled every existing User/Matter/Contract onto it — nothing lost, applied to local and production.

### Fixed
- Three places that listed "every active user" without excluding Superadmin (Users & Access, and two task-assignee pickers) would have shown the platform account as if it were a lawyer. Excluded there; a fuller per-organisation query sweep is the next phase of this work ("page per page").

## Contracts made fully independent of Legal Matters (2026-10-17)

A contract was accidentally deleted via the Legal Matters list's "Delete" action — a direct consequence of Contracts being built as a Matter subtype. Restructured Contracts to be a genuinely separate data model with full feature parity (documents, team, audit, notifications), so it can never again be touched by a Matter-scoped action.

### Added
- `Contract` — a standalone top-level model (own reference series, e.g. `UCAA/CTR/2026/0001`), replacing the `ContractDetail`/Matter combination. Holds the five tracking statuses, execution status, key dates and a source-document link directly.
- `ContractStage` — the contract lifecycle vocabulary (Not Yet Effective → Active/In Force → … → Closed/Archived), independent of `MatterType`/`StageTemplate` (the old "Contract" matter type is deactivated, not deleted, per CLAUDE.md).
- `ContractAssignment`, `ContractDocument`, `ContractDocumentVersion`, `ContractDocumentAccessLog` — mirror `MatterAssignment`/`Document`/`DocumentVersion`/`DocumentAccessLog` so contracts keep the same encrypted/scanned/versioned document pipeline, team assignment and access logging Matters have, built specifically for Contracts rather than borrowed from them.
- `/contracts/[id]` — a dedicated contract detail page (status editor, lifecycle-stage mover, team card, document upload/download/delete, a danger-zone delete reachable only from within Contracts) — contracts no longer open at `/cases/[id]`.
- `canEditContract`/`requireContractAccess`/`requireContractEdit` in `authz.ts` — the same Admin-or-Lead/Support permission model Matters use, scoped to `ContractAssignment` instead of `MatterAssignment`.
- `Notification.contractId` (nullable, alongside the existing `matterId`) so contract assignment/document notifications link to `/contracts/[id]`.

### Changed
- `/contracts`, `/contracts/new` and the Excel export now read/write the `Contract` model instead of `Matter`-with-`matterType=Contract`.
- A one-time data migration carried both existing contracts (SkyLink, Meridian) and their team assignments from the old `Matter`/`ContractDetail` rows into the new `Contract` table before those old rows were soft-deleted — no data lost, applied to both local and production.

### Removed
- `ContractDetail` model and the Contract-specific UI on the case page (`contract-details-card.tsx`) — a Matter can no longer represent a contract at all.

## Contracts register (2026-10-15)

Client feedback from the prototype demo: a dedicated place to track the organisation's contracts through receipt, legal review, internal approval, Attorney General vetting, amendments and signature — as its own register, not folded into the litigation wizard. Replaces an earlier same-day quick version (a single "Signed Yes/No" field).

### Added
- `ContractDetail` — 1:1 with `Matter` for Contract-type matters: originating department, date of receipt, date submitted for legal review, date of signature/full execution, commencement/expiry dates, outstanding action, and separate CAA/counterparty execution status (Pending/Signed).
- `ContractStatusOption` — Admin-configurable dropdown options (never hard-coded, per CLAUDE.md) backing five parallel tracking statuses: Receipt, Legal Review, Internal Approval, AG Vetting, Amendments. The contract's overall lifecycle (Not Yet Effective → Active/In Force → Suspended → Renewal Under Consideration → Expired/Terminated/Closed) uses the ordinary Matter stage lifecycle instead of a sixth status field.
- **Contracts** nav item: a dashboard + list at `/contracts` (KPI tiles — total registered, under legal review, awaiting approval/AG vetting, requiring amendments, awaiting CAA/counterparty signature, fully executed, active, expiring within 30/60/90 days — plus a sortable table), and a short dedicated intake at `/contracts/new` (title, nature, counterparty, originating department, receipt date, responsible officer, commencement/expiry dates) instead of the 9-step litigation wizard, whose service/court/CAA-position steps don't apply to a contract.
- An "Edit contract details" action on the case page's new Contract details card, permission-checked the same way as every other mutation (`requireMatterEdit`) and audit-logged.
- Two seeded example contracts (one fully executed and active, one awaiting amendments) demonstrating the register end to end.

### Changed
- The Contract matter type's lifecycle stages replaced: Draft/Under Review/Sent for Amendments/Approved/Signed/Rejected → Not Yet Effective/Active-In Force/Suspended/Renewal Under Consideration/Expired/Terminated/Closed-Archived (old stage rows deactivated, never deleted, per CLAUDE.md).
- Contract matters no longer go through the main 9-step New Matter wizard (the matter-type dropdown there now excludes Contract) — they're created via `/contracts/new`.
- The "e.g. XYZ Aviation Ltd v Civil Aviation Authority" placeholder in the matter-title field, and the two illustrative examples in `FLOWS.md`, replaced with a relatable name already used by the seeded demo data.
- Seed data pared down to real matters only: the 15 fictional demo cases removed, replaced by two real, publicly reported CAA matters from ULII judgments (Besigye v. CAA, Makuza v. CAA) alongside the two contract examples — applied to both the local and production (Vercel/Neon) databases.

### Removed
- `Matter.contractSigned` (superseded by `ContractDetail`'s execution-status fields) and the now-unused `seedNileHorizonDetail` demo-content seeding tied to a removed fictional case.

## Contracts dashboard (2026-10-15, same day)

The client shared a richer reference design for the Contracts register. Built a simpler version of it on real, computed data — no fabricated trend percentages or a "Total Contract Value" we don't track.

### Added
- Search + filter bar on `/contracts` (contract type/category, department, lifecycle stage, AG vetting status, internal approval status) — same GET-query-param pattern as the Legal Matters list.
- Three single-hue bar-list breakdowns (Contracts by Type, by Lifecycle Stage, AG Vetting Status) — design-token-compliant (one blue hue for magnitude, per spec §10; no categorical rainbow palette, since the app's tokens don't define one).
- Excel export (`/api/contracts/export`, Admin-only, audit-logged) respecting whatever filters are active, matching the existing Users export pattern.
- Table gained Department, Received date, and Execution columns to match the reference design.

## Spec/flows reconciliation (2026-10-11)

### Changed
- **No code changes.** `PROJECT_SPEC.md` and `FLOWS.md` rewritten to describe what actually shipped since the client approved the pitch-prototype pivot, instead of the original pre-pivot design: org-wide read / assignment-gated edit permission model, the unified shared dashboard, the 9-step intake flow, Overview panel (Parties folded in, not its own tab), the `DEMO_LOGIN_PASSWORD`/`REQUIRE_2FA`/`REQUIRE_PASSWORD_CHANGE` env toggles, the four new org-wide pages (Legal Documents library, External Counsel & Law Firms, Legal Resources & Links, Matter Chat — which supersedes the old "no global Messages page" decision), the 2026-10-08 terminology/nav rename, and the additive schema fields (`LawFirm`, `ResourceLink`, `GroupMessage`, `MatterMessageAttachment`/`Mention`, soft-delete columns, intake fields).
- `PROJECT_SPEC.md` §12 (build phases) now carries an explicit DONE/PARTIAL/NOT BUILT status per phase, verified against the code (not the changelog's narrative) during this pass: Phases 0–7 and 9 done; **Phase 8 (Notifications) partial** — event-triggered notifications work, but nothing sends time-based reminders yet (hearing/deadline offsets, overdue escalation, cert-expiry, digest email — no job runner exists); **Phases 10 (closure workflow), 11 (reports), 12 (case import), 13 (hardening) not built** — their pages are placeholders; Phase 14 (AI) correctly not started.
- `FLOWS.md`'s site map, onboarding, "My Day", case-page, notifications, closure, reports and import flows updated to match, with explicit "not yet built" callouts on flows 12 (reminder sends), 13 (closure), 15 (reports) and 16 (case import) so the flow doc doesn't read as already-shipped.

## Legal terminology pass (2026-10-08)

Applied `correct-terms.docx` — the department's legal-language standard — across the interface.

### Changed
- **Navigation**: Legal Dashboard, Legal Matters, Legal Calendar, Tasks & Legal Deadlines,
  Legal Documents, External Counsel & Law Firms, Legal Resources & Links, Matter Chat,
  Legal Reports & Analytics, Matter Closure Requests, Users & Access, Legal System Settings.
  Sidebar brand reads "CAA Legal Department".
- **Dashboard** wording per §3: Active Legal Matters / Currently Active, Matters Requiring
  Action / Requires Legal Attention, Upcoming Legal Deadlines / Due Within 30 Days,
  High-Risk Legal Matters / High or Urgent Legal Priority, Matters by Procedural Stage /
  Current Matter Portfolio, Matters by Risk Level / Risk Distribution Across Active Matters,
  View Detailed Report. Risk levels spelled out as High / Medium / Low **Risk**.
- **Procedural stages** renamed per §1 and §4, in the seed and in the database: Intake →
  Matter Intake, Filed & served → Filed and Served, Hearing → Hearing Stage, Application
  filed → Application Filed, Notice of dispute → Notice of Dispute, Investigation → Legal
  Investigation, Decision → **Judgment / Ruling**, Draft → **Draft / Pre-Filing**.
- Greeting addresses the person by full name, so the seeded Admin reads "Good morning,
  Head of Legal" rather than "Good morning, Head".
- "Collapse menu" → Collapse Navigation; "Sign out" → Sign Out; "New case" → New Matter.
- §2 terminology hierarchy: "Case" gives way to "Matter" in page titles and headings.

## Toasts, loader, favicon, performance (2026-10-01)

### Added
- **Toasts** (top-right) for every action: success and error messages for creating, updating, deleting, assigning, uploading, inviting, etc. `withToast(action(...), "Saved")` wraps a server action and shows its returned `error` or the success message; `toast.success/error/info` work anywhere. Chat messages and draft autosaves stay silent unless they fail. Replaces the old `window.alert` popups.
- **Loader**: the CAA logo with a thin sweeping line, shown on first load and while signing in until the dashboard is ready (`app/loading.tsx`, login overlay). Respects reduced motion.
- **Favicon / app icons** generated from the logo (`app/favicon.ico`, `icon.png`, `apple-icon.png`).

### Changed (performance)
- The session + user lookup now runs **once per request** (React `cache`) instead of in the proxy, the layout and the page separately; the proxy is a cookie-presence check for pages (full check kept for `/api/*`). Onboarding gates (forced password change, mandatory 2FA) moved to the app layout and the permission helpers (`assertOnboarded`).
- Session expiry now refreshes at most once a minute (`updateAge: 60`) instead of writing to the database on every request.
- Case page loads everything in one parallel batch (was four sequential rounds) and only loads notes, documents, folders, messages and assignable people for the tab that shows them; other tabs use counts.

## Emails and tasks (2026-10-01)

### Changed
- **Email template** redesigned: blue page, white logo badge, white card, blue button (matches the login screen). The CAA logo is attached to every email (inline by CID) so it always displays, independent of `APP_URL`. Plain-text version added for deliverability.
- **Tasks**: Admins can create a task on any case from **Tasks → New task**, and a case Lead can create one on cases they lead; either can assign it to **anyone active in the department** (not just the case team). The assignee gets an in-app notification (`TASK_ASSIGNED`; add/seed the rule to also send email). The case Tasks tab's assignee list is likewise the whole department. The server still requires Admin or the case's Lead to assign.

## UI: searchable dropdowns, row menu, team add (2026-10-01)

### Changed
- **Dropdowns**: any select with more than 7 options now has a search box (keyboard friendly); shorter lists stay native. Drop-in change to the shared `Select`, so every form gets it.
- **Row action menu (⋯)** now renders in a portal with fixed positioning and opens upward near the bottom of the screen, so it is never clipped by a table or covers the section below.
- **Case page → Team card** has an **Add** button for admins (opens the case team dialog).
- Auth screens: the tagline now reads "© 2026 CAA Legal — Case & Matter Management".

## Admin delete, department-wide visibility, branding (2026-10-01)

### Added
- **Delete user** (Admin, Users → row menu). Soft delete per the repo rules: hidden from the list and export, signed out everywhere, password removed, removed from case teams; refused while they lead an open case. Adding the same email again restores the account.
- **Delete case** and **Add people** (Admin, case page). Delete is a soft delete — the case disappears from every list, calendar, task list and dashboard and its page 404s; documents and audit history are kept.
- Schema: `User.deletedAt`, `Matter.deletedAt/deletedById` (migration `20261001150000_soft_delete_users_matters`).

### Changed
- Dashboard, Tasks and Calendar are now department-wide for every account (same view as the Admin); what someone can *do* is still gated per action (Admin or assigned lawyer). Chat stays scoped to the cases a lawyer is assigned to (Admin sees all).
- Links and Law Firms: only Admins see/use the add buttons (enforced on the server too). Documents: anyone can upload; only Admins can delete.
- Case Overview heading "How it came in" is now **Matter intake**; the parties group reads "Parties · CAA is …".
- Branding: "UCAA Legal Department" is now **CAA Legal Department** on the login screens and in labels; auth screens show © 2026 under the form.

## New case intake: 9-step flow (2026-10-01)

### Changed
- **Case Overview** now shows what was captured at onboarding: a plain-language status banner (On track / Due soon / Action needed / On hold / Closure requested / Closed), quick tiles, then "How it came in", parties, service & legal process (with response-deadline countdown), court & forum, and legal representation. The written summary sits below and stays editable.
- **New case** is now a 9-step intake with a progress rail: Matter identification → CAA position & reporting → Service / legal process → Parties → Court & judicial information → Legal representation → Matter stage → Documents → Review & submit. Our design tokens are kept; only the sequence and fields follow the intake mockups.
- The reference is generated on submit (previewed read-only in step 1). Category and matter type are chosen in step 1 because the stage list in step 7 comes from the matter type's lifecycle.
- The response deadline (step 3) and next action due (step 7) become real calendar DEADLINE entries; internal notes become the first case note; the responsible legal officer becomes the lead lawyer and is notified. Cases are created as Open.
- Documents chosen in step 8 are uploaded through the normal encrypted, virus-scanned upload right after the case is created.
- CAA positions extended (Claimant, Petitioner, Interested Party, Appellant, Respondent to Appeal, Other); the cases filter and Key facts use the same labels.
- Drafts saved by the old 5-step wizard are discarded (different shape).

- Seed: sample cases now carry intake fields (description, reported by/method, service direction, process, court station, representation); existing seeded cases are backfilled where those are empty.

### Schema (migration `20261001120000_intake_flow_fields`, additive)
- `Matter`: description, reportedAt/By/Method, serviceDirection, processNature/IssuedAt/ReceivedAt, receivedBy, legalRecipientId, courtStation, filedAt, jurisdiction, representationStatus, externalCounselName/Contact. `Party`: organisation, partyType, roleInMatter. New `ServiceDirection` enum and 6 `UcaaRole` values.

## Fixes: dashboard layout, case Overview, invite emails, migration (2026-10-01)

### Changed
- **Case page**: "Case in 30 seconds" is now **Overview** and opens with a snapshot strip (stage, next deadline, open/overdue tasks, documents, discussion) where every tile links to its tab. The lifecycle tracker shows Completed / In progress / Upcoming per stage, days spent in each, a legend, and "Jump to current stage" / "Open full timeline" links. Stages before the current one now count as completed even without a recorded move.
- **Emails**: shared template redesigned with the CAA logo header, boxed credentials card for the shared-password invite, and escaped names. The logo loads from `APP_URL`, so `APP_URL` must be the real public URL in production.

### Fixed
- **Dashboard** no longer overflows the viewport (`minmax(0,1fr)` grid track, truncating rows, scrollable stage chart).
- **Migration `20260930190000_pitch_prototype_models`** re-created tables that earlier migrations already create, so `prisma migrate deploy` failed on any existing database. It now only adds the chat pinning/soft-delete columns, `MatterMessageAttachment` and `MatterMessageMention`.

## Phase 9: Case discussion (chat) — realtime, @mentions, pinning, attachments (2026-09-30)

### Added
- **Full Case Discussion System**: Per-case collaboration thread scoped to each matter, fully integrated into the Case Page `Discussion` tab.
- **Realtime Delivery via SSE**: Server-Sent Events stream (`/api/cases/[id]/chat/stream`) with automatic reconnection and exponential backoff, broadcasting message creation, pinning, and deletion across active browser tabs with no polling.
- **Dual Attachment Capability**:
  - Direct file uploads (up to 25MB) encrypted with envelope AES-256-GCM and virus-scanned with ClamAV before storage.
  - Case document linking to attach existing case files directly into discussion threads with dedicated search picker dialog.
  - Secure download endpoint (`/api/cases/[id]/chat/attachments/[attachmentId]/download`) supporting confidentiality enforcement, PDF watermarking, and audit logging.
- **@Mentions with Notifications**: Typing `@` triggers interactive autocomplete popover with team members prioritized. Mentioning users triggers in-app and email notifications.
- **Message Pinning & "Case in 30 seconds" Integration**: Lead lawyers and Admins can pin key discussion messages. Pinned messages display in a banner inside the discussion tab and promote to the "Case in 30 seconds" catch-up panel.
- **Thread Search & Filtering**: In-thread search bar filtering messages, authors, and attachment filenames with live match counts.
- **Soft-Deletion & Audit Logging**: Authors and Lead/Admin users can soft-delete messages (`deletedAt`), and every chat mutation (post, pin, unpin, delete) writes to `AuditLog`.
- **Database & Reference Data**: Added `MatterMessageAttachment` and `MatterMessageMention` models to Prisma schema, and updated `prisma/seed.ts` with demo chat messages on the Nile Horizon case.

## Documents page: real upload, sort, sample files (2026-09-30, latest)

### Added
- "Upload document" button on `/documents` — a real upload (encrypted, virus-scanned, same pipeline as a case's Documents tab), just with a Case picker up front since this page isn't scoped to one matter.
- Sort control (Latest first / Name A–Z) on the library.
- Seed now creates 4 real sample documents (encrypted + written to disk, not fake UI rows) across a few cases, so the library shows real file icon + filename + case + folder + size instead of an empty state.

### Fixed
- `uploadDocument`'s validation broke for any form that doesn't render a `linkedEventId` field (like the new global upload dialog, which has no single timeline to link into) — `FormData.get()` returns `null` for a missing field, and zod's `.optional()` only accepts `undefined`, so it failed with "Invalid input" every time. Coalesced `null` to `undefined` before validating.

## Sidebar/dashboard cleanup, logo placement (2026-09-30, later still)

### Changed
- Sidebar nav is one flat list again — dropped the Workspace/Case management/Reporting section headers, matches the "everyone sees it all, no artificial grouping" prototype feel.
- Sidebar brand mark now uses the actual CAA logo image instead of a generic icon.
- Login screen no longer repeats the logo on the white side — it only appears once, on the blue panel.
- Dashboard greeting is just "Good morning/afternoon/evening, {name}" — dropped the descriptive subtitle under it.

### Fixed
- The "Matters by stage" and "Matters by risk" dashboard cards had a too-short fixed height (`h-[180px]`) for their content (count label + bar/donut + caption line), so the content overflowed past the card's top padding — it looked like the first bar's count label was misaligned/overlapping the card subtitle, when every bar was actually at an identical position (confirmed via bounding-box measurement); the real bug was the container being shorter than what it holds, not a per-item offset. Fixed by sizing the container to fit its content properly.

## Pitch prototype: new nav pages, login redesign (2026-09-30, later)

### Added
- **Documents** (`/documents`): org-wide, read-through library across every matter's documents, searchable by name/case, with view/download links back into the case's Documents tab. Uploading still happens from the case page.
- **Law Firms & Counsel** (`/law-firms`): directory of outside firms/counsel — new `LawFirm` model, anyone can add/edit, Admin can deactivate.
- **Links** (`/links`): quick-reference links to statutes/court portals, grouped by category — new `ResourceLink` model.
- **Group Chat** (`/chat`): org-wide chat separate from each case's own discussion thread — new `GroupMessage` model. Call buttons, attach and voice-note are UI-only for this prototype (no calling backend), and say so when clicked rather than doing nothing.
- Seed now adds two sample law firms, three sample links, and one starter group-chat message so these pages aren't empty on a fresh seed.

### Fixed
- Every sidebar link now resolves — previously Documents/Law Firms & Counsel/Links/Group Chat were in the nav but 404'd, and Reports was Admin-only despite being in every role's nav.
- A stale dev server process (holding an old, pre-migration Prisma Client in memory) was serving a generic error page for the new routes; restarting it after `prisma generate` picks up the new models.

## Login redesign to match reference (2026-09-30)

### Changed
- Rebuilt the login screen around the reference the client provided: large circular seal-style badge on the brand panel, "Welcome to CAA Legal / Case & Matter Management" heading with the logo above it on the white side, uppercase primary button, and inputs that only tint on the bottom border when focused (no ring/glow).
- Auth pages now force the light design tokens regardless of the browser/OS's dark-mode preference — there's no signed-in user yet to have picked a theme, and a dark browser was rendering the whole login page dark, which is what looked "not white" before this fix.

## Pitch prototype: org-wide visibility, nav overhaul (2026-09-30)

### Changed
- **Org-wide read access**: any lawyer can now open any case (not just ones they're assigned to) — `canAccessMatter` always allows read. Editing case data (stage, parties, summary, notes, timeline events, closure) is still limited to the case's Lead/Support or Admin, via new `canEditMatter`/`requireMatterEdit`.
- **Document uploads are org-wide**: any lawyer can upload a supporting document to any case regardless of assignment (`canUploadDocument`); deleting still requires Lead/Support/Admin.
- **Task assignment**: only a case's Lead (or Admin) can create/delete/reassign tasks (`canAssignTasks`/`requireTaskAssign`); the task's own assignee can still mark their own task done/reopened even off the case team.
- `/cases` drops the "My cases" (assigned-only) filter for lawyers — everyone sees the full case list, matching the new org-wide model.
- Sidebar rebuilt with grouped sections (Workspace / Case management / Reporting), a live open-tasks badge, and the same nav for every role (Admin gets an extra Administration section). Hearings, Parties, Audit Trail and Import dropped from the nav.
- Login screen: wider brand panel, placeholder-only fields (no visible labels) matching the reference look the client pointed to.

### Fixed
- `proxy.ts`'s route matcher didn't exclude public static files (images, fonts) — an unauthenticated request for the login page's own logo was 307'd to `/login`, breaking the image. Matcher now excludes common static asset extensions.

## Prototype dashboard (2026-09-29)

### Added
- Shared **Dashboard** for Admin and lawyers: greeting, KPI cards, matters-by-stage, matters-by-risk, cases needing attention, and deadlines requiring action. Widgets are clickable (cases, calendar, tasks, reports). Admin sees the whole portfolio; a lawyer sees only assigned matters. **New case** stays Admin-only.
- Per-case **Discussion** chat — the one place lawyers can write as well as view. `MatterMessage` table + audit on every post.
- `/tasks` is a real list (open tasks, overdue highlighted) for both roles, linked from the dashboard.
- Prototype lawyer login: `DEMO_LOGIN_PASSWORD` (currently `12345678`). Invited lawyers get that password by email and can sign in immediately with their email. Seeded lawyers use the same password.

### Changed
- Lawyers land on `/dashboard` (same layout as Admin). `/my-day` redirects there.
- On a case, lawyers are view-only (no add event, move stage, upload, task CRUD, notes, summary edit). Admin still does those actions.
- Case tabs: **Parties** removed; **Hearings & deadlines** is now **Deadlines** only.

## Phase 0 — Setup (2026-09-26)

### Added
- Next.js 16 (App Router), strict TypeScript, Tailwind v4, ESLint, Prettier, Vitest.
- Design tokens from spec §10 in `src/app/globals.css`: light and dark themes, avatar and status colours. shadcn/ui colour names map onto the same tokens.
- Fonts: Inter (UI) and Source Serif 4 (page titles).
- App shell matching the case-page mockup: sidebar with a nav for each role, top bar with search hint (Ctrl K / ⌘K), "New case" for Admin, notifications bell, user card, and a mobile menu below the desktop breakpoint.
- Placeholder pages for every nav item, each with an empty state. Shared loading skeleton, error, 403 and 404 screens.
- `requireRole()` role gate. Admin-only pages redirect lawyers to a 403 screen.
- Dev-only **role switch**, because login doesn't exist yet. Phase 1 removes it.
- Prisma 7 with the PostgreSQL adapter. Schema contains `User`, `Setting` and append-only `AuditLog`. `writeAudit()` helper.
- Seed: first Admin (flagged to change password) and 4 sample lawyers. Certificate expiry dates are relative to today.
- Docker Compose with Postgres 17 on port 5460 and Mailpit. Object storage and ClamAV sit behind the `storage` and `scan` profiles until Phase 6. There's also an `app` profile and a production Dockerfile.
- Baseline security headers.

### Notes
- MinIO no longer publishes images on Docker Hub. The S3-compatible storage image gets picked in Phase 6.

## Phase 1 — Auth & security base (2026-09-26)

### Added
- Better Auth (email + password, no public sign-up) with the `twoFactor` (TOTP + backup codes) and `haveIBeenPwned` (rejects breached passwords) plugins. `Session`, `Account`, `Verification`, `TwoFactor` tables added to the schema.
- Login screen, matching the design mockup: one centred card, no sidebar.
- One reset-password mechanism serves both a lawyer's first-time invite and any later "forgot password" — same 72-hour single-use link, different email wording (spec §15 decision).
- Mandatory 2FA: a QR code + 10 backup codes, confirmed with a live code before the gate lets the user through. Applies to a lawyer's first login and after an Admin resets someone's 2FA.
- Forced password change for the seeded Admin's temporary password.
- Account lockout: 5 failed attempts locks for 15 minutes; the Admin gets an email alert. Pure lockout logic is unit-tested (`src/lib/lockout.ts`).
- Session idle timeout: 15 minutes since the last request (`expiresIn`/`updateAge` on the Better Auth session).
- `src/proxy.ts` (Next 16 renamed `middleware.ts`) gates every route: signed out → `/login`; mid-onboarding → forced to `/change-password` or `/2fa/setup` first.
- Every auth event writes an `AuditLog` row: login, failed login, lockout, password change, 2FA enabled, sign-out.
- Sign-out button in the sidebar.
- Seed: the Admin gets a real temporary password; each lawyer gets a live activation link, emailed to Mailpit.

### Removed
- The dev-only role switch and its cookie — real accounts and real sessions now.

### Fixed while verifying
- npm resolved `prisma` and `typescript` to unstable pre-release "latest" tags in Phase 0; pinned both to their real stable releases.
- `react`/`react-dom` had drifted to different patch versions; pinned to match.
- `confirmTwoFactorSetup` read the signed-in user *after* calling `verifyTOTP`, which rotates the session on first confirmation — by then the request's own cookie was already stale, so the confirmation silently failed to record. Fixed by reading the user first.

### Verified end-to-end (real HTTP requests against a running server, not just unit tests)
Admin: temporary password → forced change → rejected on a breached password → 2FA setup (QR, backup codes, live TOTP confirmation) → dashboard. Lawyer: seeded invite link → set password → forced 2FA setup → My Day. Login: wrong password, wrong 2FA code, 5-failure lockout with the Admin email alert in Mailpit, then correct password + correct 2FA code all the way to a real session. Confirmed via the audit log and direct database checks, not just HTTP status codes.

## Phase 1 follow-up — design feedback from live testing (2026-09-26)

### Changed
- Primary colour is now Royal Blue `#4169E1` (tried a brighter `#1F51FF` first; settled on Royal Blue). Updated everywhere: tokens, avatar accents, email templates, design docs.
- Login and every auth screen use a split layout (brand panel + white form), matching the reference the client shared, instead of a single centred card.
- Input fields are sharp-cornered (`rounded-none`); cards and buttons keep their rounded corners.
- The sidebar is now filled with the brand blue (previously white with a blue accent), matching the login panel.
- Sidebar is collapsible to icons-only, with hover tooltips for each link. The toggle lives right under the logo — always visible — not at the bottom, since it would get pushed out of view as more nav links are added. Remembers the choice via `localStorage`.
- Top-bar search button shortened to just "Search" instead of a full sentence.
- Added a show/hide (eye) toggle to every password field.
- The app is pinned to the light theme for now (`data-theme="light"`) rather than following the OS setting, since dark mode isn't fully dialled in yet and was confusing during testing. Revisit once Profile & preferences (with a real theme switch) exists.
- Added `REQUIRE_2FA` env flag (default `true`) so 2FA enforcement can be switched off for local testing without touching any code. **Must be `true` before go-live** — the spec requires 2FA on every account.

### Fixed
- The seeded Admin's temporary password had characters that are easy to mistype or that a password manager can mangle; replaced with a plain, unambiguous one for local testing.

## Phase 2 — Admin Settings (2026-09-26)

### Added
- Schema: `Category`, `MatterType` + `StageTemplate`, `Forum`, `EventType`, `DocumentFolder`, `Outcome`, `NotificationRule`, `ReferenceCounter`. Everything legal stays data, never hard-coded (CLAUDE.md).
- Settings portal at `/settings`, six tabs:
  - **Categories** — subject a matter is about; colour, reorder, deactivate.
  - **Matter types & lifecycles** — process/lifecycle a matter follows, including the four sub-process templates (Interlocutory application, Appeal, Execution, Taxation of costs). Each type links to its own stage editor (add, rename, reorder, mark which stages allow closure, required-field keys per stage).
  - **Courts & forums** — Uganda's court/tribunal hierarchy (spec §3).
  - **Event & document types** — timeline event kinds and document folders.
  - **Outcomes** — Won, Lost, Settled, …
  - **Reminder schedules** — offsets/channels per trigger, and whether a lawyer can mute it. Sending reminders is Phase 8; this is just the schedule.
- Every add/rename/deactivate/reorder writes an audit log entry with before/after values.
- Seed grows to include all the above with the exact defaults from spec §5.13/§6 (9 categories, 6 matter types + 4 sub-process templates with 54 stages total, 18 forums, 10 event types, 6 document folders, 7 outcomes, 10 reminder rules).

### Verified
Full click-through against a running server and real database: added, renamed and deactivated a category (with reorder buttons); viewed matter types and drilled into Civil litigation's 11-stage lifecycle; edited a reminder rule's schedule and confirmed the change persisted; loaded every settings tab with zero console/page errors. Confirmed the seed is idempotent — re-running it twice produces the same row counts, no duplicates.

## Phase 2 follow-up — settings table design feedback (2026-09-27)

### Changed
- Settings tabs redesigned as a single horizontal row of underline tabs above the content, instead of a vertical column down the side — frees the width for the table and matches the case-page mockup's tab style. Dropped the outer "Settings" heading, which just repeated what the top bar and each tab's own title already say.
- Every settings table (categories, forums, event/document types, outcomes, matter types, lifecycle stages) now has a single "⋯" action menu per row instead of a row of separate icon buttons — Edit, Move up/down, and Deactivate/Reactivate (in red) all live in one dropdown. Much less clutter, especially on narrower screens.

### Fixed
- Local Mailpit clashed with another project's on ports 1025/8025; moved ours to 1026/8026 in `docker-compose.yml`, `.env(.example)`, the seed script and the README.

## Phase 2 follow-up — top-placed add, real delete (2026-09-27)

### Changed
- "+ Add" now sits above the table on every settings page, instead of below it — no more scrolling past a long list to add something.
- Every settings row's "⋯" menu gets a **Delete** option alongside Deactivate. This is a real, permanent delete (not soft) — safe right now because nothing in the app references these rows yet (matters don't exist until Phase 4). Confirmed with a browser dialog before it runs. Deactivate stays the everyday tool; Delete is for cleaning up a genuine mistake. Once later phases add matters/documents/events that reference these tables, delete must first check nothing uses the row (spec §5.13: "hard delete only if never used") — flagged in code comments at each delete action so it isn't missed.

### Verified
Created a test category, deleted it through the real UI (confirmed the browser dialog, confirmed the row disappeared entirely rather than just greying out) — checked with a live browser session against the running app, not just code review.

## Phase 3 — Users (2026-09-27)

### Added
- `/users`: list every lawyer (and the Admin), invite a new lawyer, edit their details, deactivate/reactivate, resend a pending invite, and force sign-out of all their sessions.
- No schema changes — everything needed was already on `User` from Phase 0.
- Inviting a lawyer reuses the exact same reset-password email as `/forgot-password` (spec §15 decision) — no separate invite mechanism to maintain.
- Status is computed, not stored: **Invited** (account exists, never activated) vs **Active** (has signed in and set a password) vs **Deactivated**.
- Practising certificate expiry gets a visual badge — amber within 60 days, red once expired — reusing the "Practising certificate expiring" reminder trigger seeded in Phase 2.
- Deactivating a lawyer revokes every session immediately (FLOWS §19); "Sign out all sessions" does the same without deactivating the account (e.g. a lost laptop).
- Users are never hard-deleted (CLAUDE.md) — no Delete option here, deactivate is the only removal path. An Admin can't deactivate their own account.
- Deliberately **not built yet**: "reassign all of a departing lawyer's cases." There's no `Matter` table until Phase 4, so there's nothing to reassign — this arrives as part of Phase 4's deactivation flow instead of being faked now.

### Verified
Full browser click-through against the running app: created a lawyer, confirmed the invite email actually arrived in Mailpit, confirmed the new account shows "Invited" with a cert-expiry warning, edited their title, ran "sign out all sessions", deactivated (with the confirmation dialog) and reactivated, and confirmed the Admin's own account can't be deactivated (button disabled). Zero console/page errors throughout.

## Phase 3 follow-up — slide-over add forms, sidebar quick-add (2026-09-27)

### Changed
- Every "Add" form (categories, forums, event/document types, outcomes, matter types, lifecycle stages, lawyers) now opens as a right-side slide-over panel with a blue header, triggered by a primary blue button in the page's own header — instead of an inline form that pushed the table down. Closes on Escape or clicking outside.
- New shared `src/components/ui/slide-over.tsx` and `src/components/app/add-reference-button.tsx` (the generic version used by the five simple settings tables).
- Removed "+ New case" from the top bar — it only ever made sense on the Cases page, not floating on every screen. It now lives as a real button on the Cases page itself.
- Added a small "+" quick-add icon next to **Cases** and **Users** in the sidebar, so adding one is one click from anywhere, without visiting the list first. Cases' "+" goes straight to the (multi-step, so it gets a full page, not a drawer) New Case wizard; Users' "+" opens the Add lawyer panel directly via `/users?new=1`.

### Verified
Full browser click-through: sidebar "+" opens the Add lawyer panel and creates a real lawyer; Categories' "Add" opens its panel, Escape closes it; the top bar no longer shows "New case" anywhere, and the Cases page has its own. Zero console/page errors.

## Phase 3 follow-up — user detail page, filters, Excel/PDF export, flexible import (2026-09-27)

### Added
- `/users/[id]`: click any row to open a lawyer's detail page — full profile, 2FA/last-login/account-created facts, and their last 25 audit log entries in plain language. Edit, resend invite, sign out sessions, and deactivate/reactivate all work from here too (reuses the existing Phase 3 actions, no new mutation logic).
- Filters on `/users` (status, department, cert expiring within 60 days) live in the URL (`?status=&department=&certExpiring=`), so a filtered view is bookmarkable and drives the export links too.
- Excel and PDF export of the (filtered) user list — `/api/users/export?format=xlsx|pdf` — Admin-only, audited (`user.export`).
- Flexible Excel import: download a template, upload any `.xlsx` with a header row (columns can be renamed/reordered — headers are matched by alias, e.g. "Full Name" or "Lawyer Name" both map to Name), remap any column by hand with instant re-validation (no re-upload needed), preview flags missing/invalid/duplicate/already-registered rows before anything is created, then imports the valid rows and sends each a normal invite email.
- New `ImportBatch` model records every import run (counts, per-row errors) and supports **rollback** within 24 hours — deactivates every account the batch created and revokes their sessions (never a hard delete, per CLAUDE.md). Import history with rollback lives at the bottom of `/users/import`.
- No seed data added for `ImportBatch` — it's a transactional/audit record of a real import run, not reference data an Admin configures.

### Changed
- Add lawyer's form and the Users filter bar were visibly plainer than the rest of the app (flagged from a design reference showing grouped sections with numbered headings, icon-prefixed fields, and consistently sharp inputs). Added `src/components/ui/select.tsx` (a native `<select>` styled to match `Input` exactly — `appearance-none` plus `rounded-none`, since a bare `<select>` renders with the OS's own rounded chrome regardless of Tailwind classes unless appearance is reset) and `src/components/ui/form-section.tsx` (numbered heading + divider, used to group related fields). Add lawyer now groups into "Contact information" / "Professional details" with leading icons on every field; the filter bar and every settings "Add" form's `<select>` picked up the same fix for consistency. Widened the slide-over panel from 560px to 640px to fit two columns comfortably.

### Verified
Full Playwright-driven browser run against the running dev server (temp-installed, not a project dependency): clicked into a user's detail page and confirmed profile + activity log; applied and cleared each filter; downloaded and opened both the Excel and PDF exports; downloaded the import template; built a real test workbook covering a clean row, a missing email, an invalid email, a duplicate-in-file, an already-registered email, and an unreadable date, and confirmed the preview flagged exactly the right rows with the right reasons; confirmed auto column-detection on aliased headers; imported the valid rows and confirmed the invite emails actually arrived in Mailpit; rolled the batch back and confirmed the created accounts were deactivated (not deleted); confirmed a batch outside the 24-hour window can't be rolled back. Along the way, caught and fixed a real counting bug: `confirmImport`'s skipped-row count matched failed rows by email, so a duplicate-email row that shared its email with a row that *was* created got silently excluded from the failure count — switched to matching by row number instead. Deleted all test users/import batches created during this run afterwards; uninstalled Playwright and confirmed `package.json`/`package-lock.json` were unaffected.

## Phase 7 — Calendar, hearings, deadlines, tasks (2026-09-28)

### Added
- `/calendar`: a real Month/Week/Day/Agenda calendar (FullCalendar) — "My calendar" for a lawyer (their own hearings, deadlines, tasks and personal entries), "Department calendar" for the Admin (everyone's, filterable by lawyer). Click any entry for a detail panel (what it's for, an Open case link, Record outcome when it's due). Add a personal entry (leave, training) that only affects availability, not tied to a case.
- **Clash detection**: a banner warns when the same lawyer has two open hearings overlapping in time.
- **Record outcome** (FLOWS §7) — the richest piece of this phase: Proceeded (notes + optional next date), Adjourned (reason + required next date — automatically creates the follow-up hearing and chains it to the original via `nextEntryId`), Ruling/judgment delivered (logs a timeline event and, if a matching Deadline Rule exists, automatically creates a suggested task), Directions given (one task per line, due on a given date or 7 days out by default).
- **Schedule hearing** and **Add deadline** are real now in the case header's ⋯ menu (previously disabled Phase-7 placeholders).
- New **Hearings & deadlines** and **Tasks** tabs on the case page, replacing their Phase-5 placeholders — full task CRUD (complete, reopen, mark not applicable with a reason, delete).
- New **Deadline rules** tab in Admin Settings (reusing the existing reference-table pattern) — when a timeline event of a given type is logged or a matching hearing outcome is recorded, the app suggests a deadline a configured number of days later. Seeded with three illustrative starting points; the Admin is expected to review actual limitation periods for their jurisdiction — nothing legal is hard-coded (CLAUDE.md).
- **Real .ics subscription feed** (`/api/calendar/feed.ics?token=`, the `ics` package) — token-authenticated since calendar apps poll it without a browser session; shows only the case reference and time by default, never confidential details (spec §5.8). The token is lazily generated from a "Subscribe (.ics)" button on the calendar page and copied to the clipboard.
- New models: `CalendarEntry`, `Task`, `DeadlineRule`; `User` gained an `icsToken` column.
- FullCalendar (`@fullcalendar/{core,react,daygrid,timegrid,list,interaction}`) pinned to `6.1.21` across every package — `core`/`react` have a stable `7.x` on their own `latest` tag, but the view plugins (`daygrid`, `timegrid`, etc.) don't yet, so installing "latest" across the board would have silently mixed an incompatible major version into the mix. Same category of trap as the `prisma`/`typescript` prerelease-tag issue noted earlier in this project, just harder to spot since `7.1.0` itself is a real stable release — only the *combination* is broken.

### Fixed
- **Real bug caught during live testing, not by inspection**: both the Record-outcome and Schedule-hearing/Add-deadline dialogs conditionally render different fields depending on a selection (outcome type; hearing vs. deadline), and reading an unrendered field via `formData.get()` returns `null` — which fails the zod schema (expects a string) instantly and silently, before the action does anything. This meant recording any outcome other than the exact fields present, and **every** "Add deadline" (since deadlines don't render the hearing-only court/courtroom fields), failed with no created record — the form just silently closed as if it worked. Never would have surfaced testing only the "happy path" combination (hearing fields, on a hearing). Fixed by coercing every optional field to `""` at the call site before sending.

### Verified
Full Playwright run against the running dev server: the seeded mediation session and tasks render correctly on the calendar and in the case's Hearings/Tasks tabs; opened an entry's detail panel and confirmed the Open case link; added a personal entry and confirmed it renders; generated and fetched the `.ics` feed directly and confirmed it's a real, parseable `VCALENDAR` containing the case reference; scheduled a hearing and a deadline from the case header and confirmed both appear (catching the null-field bug on the deadline path in the process); recorded an Adjourned outcome and confirmed the original entry shows the outcome and a real follow-up entry was created; recorded a Ruling outcome and confirmed — via direct database check, since the UI check itself had a timing flake — that it logged a timeline event and created the Deadline-Rule-suggested task ("Comply with ruling", the rule tied to the "Ruling" event type, correctly distinct from "Notice of appeal due" which is tied to "Judgment / order"); added and completed a task. All test data was removed and the mockup case's two seeded calendar/task items, its seven timeline events, and `lastActivityAt` were confirmed back to their exact original state afterward. Playwright was a temporary install; `package.json`/`package-lock.json` only changed for FullCalendar and `ics`.

## Phase 6 — Secure documents (2026-09-28)

### Added
- Documents tab is real: drag-and-drop upload, folders, tags, per-document confidentiality (inherits the matter's by default), versioning (re-uploading the same file name in the same folder creates the next version — old ones stay downloadable), soft delete with Admin-only restore/permanent-delete, and linking a document as evidence to a timeline event.
- **Real envelope encryption** (`src/lib/documents/encryption.ts`): every file gets its own random AES-256-GCM key, which is itself encrypted by a server master key (`DOCUMENT_MASTER_KEY`, generated and kept outside the database) before being stored — a stolen database row alone is useless. SHA-256 of the plaintext is stored per version to prove a file wasn't altered.
- **Real virus scanning** (`src/lib/documents/virus-scan.ts`): a hand-rolled clamd INSTREAM TCP client, no scanning library dependency. Fails closed — if the scanner is unreachable, the upload is rejected, never silently accepted. Verified against a real ClamAV container with the actual industry-standard EICAR test file, which was correctly detected and blocked (`stream: Eicar-Test-Signature FOUND`) and logged.
- **File type verified by content, not extension** (`src/lib/documents/file-signatures.ts`): checks magic bytes for PDF/PNG/JPEG/Office-zip/plain-text; anything else (e.g. an executable renamed to `.pdf`) is rejected before it ever reaches storage or the scanner.
- **Real PDF watermarking** (`src/lib/documents/watermark.ts`, via `pdf-lib`): every view/download stamps "name · date/time" onto each page at request time, computed fresh for whoever is looking right now — not baked in at upload time.
- Every view/download/print streams through `/api/documents/[versionId]`, which re-checks matter access and confidentiality on every single request (no cached permission, no direct storage URL ever handed out) and writes both an audit-log entry and a `DocumentAccessLog` row. **Highly confidential** documents are view-only for non-Admins — no download link is even rendered, and the route enforces it server-side regardless.
- New models: `Document`, `DocumentVersion`, `DocumentAccessLog`, `EventDocument` (links a document to a timeline event as evidence — spec says this blocks deletion without Admin, enforced in `deleteDocument`).
- Storage is local, encrypted filesystem for now (`src/lib/documents/storage.ts`, `DOCUMENT_STORAGE_DIR`) behind a two-function adapter (`putObject`/`getObject`/`deleteObject`) — see "Changed" below for why, and it's the only file a real S3-compatible swap would touch.
- `REQUIRE_VIRUS_SCAN` env toggle added, following the same pattern as Phase 1's `REQUIRE_2FA` — must be `true` before go-live; `false` is a documented dev-only bypass for environments with no clamd running, and the reason is always recorded in `DocumentVersion.scanDetail`, never silently swallowed.

### Changed
- **Object storage**: the plan was S3-compatible storage (MinIO) from the start (`docker-compose.yml` already had the service scaffolded). Tonight, MinIO's Docker Hub image turned out to require a paid login (a licensing change, not a config error), and pulling the open alternative, SeaweedFS, didn't complete in this environment either — both are network/registry issues, not code problems. Shipped Phase 6 on encrypted local filesystem storage instead so upload/download/encryption/scanning/versioning all work today; swapping in real object storage later is a rewrite of one file (`src/lib/documents/storage.ts`), not a redesign.
- Activity tab's audit-entity list extended to include `Document`, and its label map now covers every document action (upload, new version, delete, restore, permanent delete, blocked-infected-upload, view, download, print).

### Fixed
- **Real bug caught during live testing, not by inspection**: clamd's INSTREAM protocol reply is NUL-terminated, and that raw `\0` byte was being passed straight into `writeAudit`'s JSON payload — Postgres's `jsonb` column rejects an embedded NUL outright (`22P05: unsupported Unicode escape sequence`), which crashed the *entire upload* the moment a real infected file was scanned. Never would have shown up testing with clean files only. Fixed by stripping NUL bytes from the clamd response before it touches anything downstream.

### Verified
Full Playwright run against the running dev server, with a real ClamAV container (`docker compose --profile scan up -d clamav`) and `REQUIRE_VIRUS_SCAN=true` — not the dev bypass: uploaded a real PDF and confirmed it's listed; fetched the view and download routes directly and confirmed the returned bytes are a valid, larger (watermarked) PDF; re-uploaded the same file name and confirmed a new version; uploaded the actual EICAR test string (passed as an in-memory buffer in the test — writing it to disk got it quarantined by the host's own antivirus within milliseconds, which is itself a nice confirmation that EICAR detection is taken seriously at every layer) and confirmed the real scanner flagged it, the upload was rejected, and the block was logged; uploaded a Highly Confidential document and confirmed the UI renders no download link for it at all; soft-deleted a document and confirmed it appears in the Admin-only "Deleted" section; confirmed the Activity tab shows every one of these document actions. Along the way, caught and fixed the NUL-byte crash above — the isolated repro (bypassing my own combined test script) was what actually surfaced it. Test documents, their storage files, and the matter's `lastActivityAt` were reset back to the seeded demo state afterward. Playwright was a temporary install; `package.json`/`package-lock.json` only changed for `pdf-lib`.

## Phase 5 — Case page (2026-09-28)

### Added
- `/cases/[id]`: the full case page — header (chips, team avatars, Add event / Move stage / ⋯ menu), a horizontal lifecycle tracker (click any stage to see its dates and events), the "Case in 30 seconds" panel (versioned summary, Key facts, Team — Deadlines card present but empty until Phase 7's calendar), and an 8-tab strip matching the mockup.
- Three new models: `Event` (the timeline), `SummaryVersion` (summary edits keep every previous version, never overwritten), `Note` (shared or private — private notes are filtered out in the query itself for anyone but the author or an Admin, not just hidden in the UI). `MatterStage` gained a `fields` JSON column to hold a stage's `requiredFields` answers when moving into it.
- **Timeline** tab: every event, filterable by type. **Parties** tab: full CRUD on the parties captured during the wizard. **Notes** tab: add/edit/delete, private notes restricted at the query level. **Activity** tab (a small bonus beyond this phase's one-line scope, since it reuses AuditLog and the label-map pattern already built for Users): lawyers see what happened; Admins additionally see the raw before/after audit detail.
- **Move stage**: pick any stage (skip forward freely; moving backward requires a reason), collects a target stage's required fields if it has any, closes the previous `MatterStage` row and opens a new one, logs a timeline event, and — like every mutation this phase — writes an audit entry and bumps `lastActivityAt`.
- **Reassign** and **Put on hold / Resume** built now in the ⋯ menu, since both only needed models that already existed (`MatterAssignment`, `Matter.status`). **Schedule hearing**, **Add deadline**, **New application** and **Request closure** appear in the same menu but disabled with a "Phase N" label — visible so the menu matches the mockup, but nothing pretending to work.
- `requireMatterAccess()` added to `authz.ts` — the case-page equivalent of `requireRole()`, used by the page and every action in it.
- Case list rows are finally clickable, now that there's a real page to send them to.
- Seed: the mockup case (`docs/design/case-page.html`) gets its real summary, 7-event timeline and pinned-equivalent note, matched to the actual mockup content — matched by an idempotency check (skips if the case already has events) so re-seeding never duplicates them, and reachable even when the matter itself already existed from an earlier seed run.

### Verified
Full Playwright run against the running dev server: opened the mockup case from the list, expanded a completed stage to see its logged events, added a timeline event, edited the summary (confirmed a new version, not an overwrite), moved the stage forward with a note (tracker, timeline and "days in stage" all updated), added a party and a private note, opened the Activity tab and confirmed the admin-only before/after detail renders, confirmed every unbuilt tab shows its correct "Phase N" placeholder, reassigned the lead (old lead correctly dropped from the team, timeline logged it), and put the case on hold then resumed it. Because this exercised the *actual* seeded mockup case rather than disposable test data, restored it back to its exact original state afterward (summary, stage, team, timeline, party) and re-ran the seed to confirm it reproduces cleanly. Caught and fixed one mistake in that restore step itself — recreating the opposing party without checking it was already there, leaving a duplicate — before considering the case clean. Playwright uninstalled, `package.json`/`package-lock.json` unaffected.

## Phase 4 — Cases core (2026-09-27)

### Added
- New Prisma models: `Matter`, `MatterAssignment`, `MatterStage`, `Party`, `WizardDraft`, plus the enums spec §7 calls for (`UcaaRole`, `Priority`, `Confidentiality`, `MatterStatus`, `AssignmentRole`, `PartyKind`). Money (`amountClaimed`/`amountAgainst`) uses `BigInt`, not `Int` — CLAUDE.md says "integer UGX" but doesn't fix a width, and a national claim can run past Postgres's 32-bit `Int` range. Deliberately not built yet: `SubProcess`, timeline `Event`, `CalendarEntry`/`Task`, documents, discussion, closure request, notifications, saved views — all later phases, so nothing here is a stand-in for them.
- `/cases/new`: the 5-step wizard (Basics → Forum → Parties → Facts & value → Assign & start) as its own full page, autosaving a per-Admin draft (`WizardDraft`) 700ms after every change. Forum step is skippable for advisory matters. Duplicate check on court case number or opposing-party name warns before creating, with an explicit "Create anyway" to proceed. Creating a case is one transaction: allocates the reference (`UCAA/<prefix>/<year>/<number>`, `src/lib/reference.ts`, atomic per prefix+year via `ReferenceCounter`), creates the Matter, its opening `MatterStage`, the lead/support `MatterAssignment` rows, and any `Party` rows, then clears the draft.
- `/cases`: full case list — sort by title, priority, value or last activity; filter by status, stage, category, matter type, forum, lawyer, priority, UCAA role and value range; time filter (today/week/month/quarter/year/custom) against opened, closed or last-activity date, anchored to Kampala calendar days (`src/lib/date-range.ts`). Search matches title, reference, court number, ECCMIS number and party names. A lawyer's `/cases` ("My cases") is silently scoped to matters they lead or support; the lawyer filter dropdown itself is hidden for them since it could never show anyone else's cases anyway.
- `canAccessMatter(userId, role, matterId)` added to `src/lib/authz.ts` — Admin sees everything, a lawyer only what they're assigned to. Not called anywhere yet (nothing reads a single matter directly until Phase 5's case page), but the earlier work landing this phase needed the shape agreed now rather than guessed at later.
- Seed grows to 15 realistic cases spread across every matter type, lawyer and a few statuses (11 open, 1 on hold, 3 closed), including the exact mockup case (`docs/design/case-page.html`) — UCAA v. Nile Horizon Aviation Ltd, UGX 1.84bn, Mediation stage, Agnes Nakato leading with Brian and Carol supporting. Seeded cases are matched by their (fixed, deterministic) reference on re-run, so reseeding never duplicates them; the shared `ReferenceCounter` is advanced past every number the seed used — but never moved backwards, in case a real case was created between seed runs — so the wizard's next real case this year can't collide with a seeded one.

### Changed
- Not yet built, called out on the Assign & start step itself rather than silently omitted: first deadline/hearing and initial documents (both need models that don't exist until Phases 6–7), and notifying assigned lawyers (Notification doesn't exist until Phase 8) — the assignment itself is still fully real and audited.
- Sorting by priority needed severity order (LOW < MEDIUM < HIGH < URGENT), not the enum's alphabetical string order — fetched in a stable DB order and re-sorted in JS by an explicit rank map instead.

### Verified
Full Playwright run against the running dev server: the 15-case list loads with correct data; search, every filter, sort-by-priority and the "this year" time filter each narrow the list correctly; ran the wizard end-to-end (all 5 steps, a matter type choice correctly populating that type's stages, lead workload counts, support-lawyer checkboxes) and confirmed the created case appears in the list with the right reference, stage, value and team; triggered the duplicate-court-number warning on a second submission and confirmed "Create anyway" and "Cancel" both behave, then discarded that draft and confirmed it's gone. Test case and its draft deleted afterwards; Playwright uninstalled, `package.json`/`package-lock.json` unaffected.
