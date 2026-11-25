/** All dates are stored in UTC and displayed in Kampala time (CLAUDE.md conventions). */
export const APP_TIME_ZONE = "Africa/Kampala";
export const APP_LOCALE = "en-UG";

export function formatDate(date: Date, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat(APP_LOCALE, { timeZone: APP_TIME_ZONE, ...options }).format(date);
}

/** Time-of-day greeting in Kampala, addressing the person by their full name — the account
 *  name is often a role ("Head of Legal", "Managing Partner"), and clipping it to a first
 *  word turned that into "Head" (correct-terms §1). */
export function greetingFor(date: Date, fullName: string) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: APP_TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(date),
  );
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return `${hello}, ${fullName.trim()}`;
}

/** Short relative label ("2m", "3h", "5d") for recent timestamps; falls back to a date
 *  once it's further back than a week, where "N days" stops being useful at a glance. */
export function timeAgo(date: Date, now: Date = new Date()) {
  const seconds = Math.max(0, Math.round((now.getTime() - date.getTime()) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  return formatDate(date);
}

/** Money is stored as integer UGX. */
export function formatUGX(amount: number | bigint) {
  return `UGX ${new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: 0 }).format(amount)}`;
}

/**
 * Due dates (tasks, deadlines) are calendar days: a date-only "25 Nov" is stored as midnight UTC
 * that day, which is already 03:00 in Kampala — so `dueAt < now` flagged things "Overdue" from
 * 3am on the very day they were due. Something is overdue once its Kampala day has *ended*:
 * stored before midnight-UTC of today's Kampala date. Use this cutoff for in-memory checks and
 * for database `lt` filters alike, so a count and the badges next to it always agree.
 */
export function overdueCutoff(now: Date = new Date()): Date {
  return new Date(`${kampalaDate(now)}T00:00:00.000Z`);
}

/** The Kampala calendar date of an instant, as YYYY-MM-DD (e.g. for all-day calendar items). */
export function kampalaDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(date);
}

export function isOverdue(due: Date | string, now: Date = new Date()): boolean {
  return new Date(due).getTime() < overdueCutoff(now).getTime();
}
