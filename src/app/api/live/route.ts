import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { db } from "@/lib/db";
import { extractMentionIds } from "@/lib/mentions";
import { NOTIFICATION_INCLUDE, toNotificationItem, type NotificationItem } from "@/lib/notifications/item";

export const dynamic = "force-dynamic";

export type LiveSync = {
  /** The server's clock when this was answered (ISO) — the next call's `since` (the client backs off a little for overlap). */
  cursor: string;
  /** Unread bell entries, so the badge is right without a second call. */
  unreadCount: number;
  /** Bell entries created or refreshed since `since` ("N new messages" collapses re-stamp their row). */
  notifications: NotificationItem[];
  /** Department messages since `since` that earned no bell entry of their own: a silent unread bump. */
  departmentMessageIds: string[];
};

const MAX_ITEMS = 50;

/**
 * The bell's and sidebar's live feed, as a poll (see lib/chat/sync.ts for why it isn't a held-open stream).
 * Without `since` it only reports the count and where "now" is, so a freshly loaded page doesn't replay history.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const cursor = new Date();
  const sinceRaw = request.nextUrl.searchParams.get("since");
  const sinceMs = sinceRaw ? Date.parse(sinceRaw) : NaN;
  const since = Number.isFinite(sinceMs) && sinceMs > 0 ? new Date(sinceMs) : null;

  const unreadCount = await db.notification.count({ where: { userId: user.id, readAt: null } });
  const body: LiveSync = { cursor: cursor.toISOString(), unreadCount, notifications: [], departmentMessageIds: [] };
  if (!since) return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });

  const inDepartment = Boolean(user.organizationId) && (user.role === "ADMIN" || user.role === "LAWYER");
  const [rows, quiet, groupRows] = await Promise.all([
    db.notification.findMany({
      where: { userId: user.id, createdAt: { gt: since } },
      orderBy: { createdAt: "desc" },
      take: MAX_ITEMS,
      include: NOTIFICATION_INCLUDE,
    }),
    // Someone who turned a kind of notification off in-app gets no live push for it (their bell still lists it).
    // Only for kinds that may be muted: hearings, deadlines and security alerts ignore preferences (see notify()).
    db.notificationPreference.findMany({ where: { userId: user.id, inApp: false, rule: { mutable: true } }, select: { type: true } }),
    inDepartment
      ? db.groupMessage.findMany({
          where: { organizationId: user.organizationId!, createdAt: { gt: since }, authorId: { not: user.id }, deletedAt: null },
          orderBy: { createdAt: "asc" },
          take: MAX_ITEMS,
          select: { id: true, body: true, replyTo: { select: { authorId: true } } },
        })
      : Promise.resolve([]),
  ]);

  const muted = new Set(quiet.map((q) => q.type));
  body.notifications = rows.filter((r) => !muted.has(r.type)).map(toNotificationItem);
  // A mention or a reply to you already has its own bell entry — don't count it twice.
  body.departmentMessageIds = groupRows
    .filter((m) => m.replyTo?.authorId !== user.id && !extractMentionIds(m.body).includes(user.id))
    .map((m) => m.id);

  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
