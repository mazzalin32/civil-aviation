import { kampalaDate } from "@/lib/time";
import { NextResponse, type NextRequest } from "next/server";
import { createEvents, type EventAttributes } from "ics";
import { db } from "@/lib/db";
import { visibleMattersWhere } from "@/lib/authz";

function toDateArray(d: Date): [number, number, number, number, number] {
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()];
}

/**
 * .ics subscription feed (spec §5.8): a phone/Outlook calendar shows only the case reference
 * and time by default — never confidential details. Token-authenticated since calendar apps
 * poll this URL directly, without a browser session.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) return new NextResponse("Missing token", { status: 401 });

  const user = await db.user.findUnique({ where: { icsToken: token }, select: { id: true, role: true, organizationId: true, isActive: true, deletedAt: true } });
  // A deactivated or deleted account's subscription must stop, not keep feeding its old schedule.
  if (!user || !user.isActive || user.deletedAt) return new NextResponse("Invalid token", { status: 401 });

  const notDeleted = { NOT: { matter: { deletedAt: { not: null } } } };
  const visible = visibleMattersWhere(user);
  const sameOrg = { OR: [{ matterId: null }, { matter: visible }] };
  const where =
    user.role === "ADMIN" ? { ...notDeleted, ...sameOrg } : { AND: [notDeleted, sameOrg], OR: [{ assigneeId: user.id }, { userId: user.id }] };
  const [entries, tasks] = await Promise.all([
    db.calendarEntry.findMany({ where, include: { matter: { select: { reference: true } } } }),
    db.task.findMany({
      where:
        user.role === "ADMIN"
          ? { ...notDeleted, matter: visible }
          : { ...notDeleted, assigneeId: user.id, matter: visible },
      include: { matter: { select: { reference: true } } },
    }),
  ]);

  // startInputType/startOutputType default to "local" in the `ics` library — i.e. whatever
  // timezone the server process happens to be running in, not necessarily UTC. These
  // timestamps are already UTC (CLAUDE.md), so both must be pinned explicitly: without this,
  // the feed only renders correctly by accident, on a host whose local TZ is UTC.
  // Deadlines and tasks are due on a *day*: an all-day event on its Kampala date (DTSTART;VALUE=DATE),
  // not a 3am slot — date-only values are stored as midnight UTC, which is 03:00 in Kampala.
  const allDay = (d: Date) => {
    const [y, m, day] = kampalaDate(d).split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, day + 1));
    return {
      start: [y, m, day] as [number, number, number],
      end: [next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()] as [number, number, number],
    };
  };

  const events: EventAttributes[] = [
    ...entries.map((e): EventAttributes =>
      e.kind === "DEADLINE"
        ? {
            uid: `entry-${e.id}@caa-legal`,
            title: e.matter ? `${e.matter.reference} — ${e.kind}` : e.title,
            ...allDay(e.startsAt),
          }
        : e.endsAt
        ? {
            uid: `entry-${e.id}@caa-legal`,
            title: e.matter ? `${e.matter.reference} — ${e.kind}` : e.title,
            start: toDateArray(e.startsAt),
            startInputType: "utc",
            end: toDateArray(e.endsAt),
            endInputType: "utc",
          }
        : {
            uid: `entry-${e.id}@caa-legal`,
            title: e.matter ? `${e.matter.reference} — ${e.kind}` : e.title,
            start: toDateArray(e.startsAt),
            startInputType: "utc",
            duration: { hours: 1 },
          },
    ),
    ...tasks.map(
      (t): EventAttributes => ({
        uid: `task-${t.id}@caa-legal`,
        title: t.matter ? `${t.matter.reference} — Task due` : "Task due",
        ...allDay(t.dueAt),
      }),
    ),
  ];

  const { error, value } = createEvents(events, {
    calName: "CAA Legal",
    productId: "-//CAA Legal//Case Calendar//EN",
  });
  if (error || !value) return new NextResponse("Could not generate calendar", { status: 500 });

  return new NextResponse(value, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="caa-legal.ics"',
      // Google ignores this hint and polls on its own schedule regardless, but it's still
      // correct iCal practice — and it's honoured by Outlook/Apple Calendar.
      "Cache-Control": "private, max-age=1800",
    },
  });
}
