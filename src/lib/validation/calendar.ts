import { z } from "zod";

// A field the form didn't render (e.g. Admin-only) arrives from FormData as null, not undefined —
// treat that as empty too, or the whole form fails with a bare "Invalid input".
const optionalText = (max: number) => z.preprocess((v) => v ?? undefined, z.string().trim().max(max).optional().or(z.literal("")));

export const personalEntrySchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(200),
  startsAt: z.string().min(1, "Choose a date/time"),
  endsAt: optionalText(40),
  matterId: optionalText(40),
  // Who this entry is for — only an Admin may set this to someone other than themselves.
  forUserId: optionalText(40),
});

export const recordOutcomeSchema = z.object({
  entryId: z.string().min(1),
  outcomeType: z.enum(["PROCEEDED", "ADJOURNED", "RULING", "DIRECTIONS"]),
  outcomeNote: optionalText(2000),
  adjournmentReason: optionalText(500),
  nextDate: optionalText(40),
  directions: optionalText(4000), // one instruction per line
});

export const scheduleEntrySchema = z.object({
  matterId: z.string().min(1),
  kind: z.enum(["HEARING", "MENTION", "MEDIATION", "JUDGMENT", "DEADLINE"]),
  title: z.string().trim().min(1, "Enter a title").max(200),
  startsAt: z.string().min(1, "Choose a date/time"),
  forumId: optionalText(40),
  courtroom: optionalText(80),
  purpose: optionalText(300),
  isCritical: z.coerce.boolean().default(false),
  assigneeId: optionalText(40),
});

export const taskSchema = z.object({
  matterId: z.string().min(1),
  title: z.string().trim().min(1, "Enter a title").max(200),
  assigneeId: z.string().min(1, "Choose an assignee"),
  dueAt: z.string().min(1, "Choose a due date"),
});

export const naSchema = z.object({
  reason: z.string().trim().min(1, "Say why this isn't applicable").max(300),
});
