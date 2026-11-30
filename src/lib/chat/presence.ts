import "server-only";
import { db } from "../db";
import { TYPING_WINDOW_MS, type Receipt } from "./receipts";

/** The key a conversation's presence rows are filed under: a case's id, or "dept:<organizationId>". */
export const caseThreadKey = (matterId: string) => matterId;
export const departmentThreadKey = (organizationId: string) => `dept:${organizationId}`;

export type Presence = {
  /** Everyone else in the chat, with how far each has received / read it. */
  receipts: Receipt[];
  /** Who is typing right now (never you). */
  typing: { id: string; name: string }[];
};

type Input = {
  threadKey: string;
  /** Which "last read" table this thread uses. */
  kind: "case" | "department";
  matterId?: string;
  organizationId: string;
  viewerId: string;
  /** Everyone who can open the chat (the viewer included). */
  participants: { id: string; name: string }[];
};

/**
 * Receipts and typing for a thread, as the viewer's poll sees them (see lib/chat/sync.ts) — and, as a side
 * effect, the moment this person's screen *receives* messages: once the thread holds a message from someone
 * else newer than their last "delivered", it is stamped now. (That write happens once per new message, not on
 * every poll.)
 */
export async function loadPresence({ threadKey, kind, matterId, organizationId, viewerId, participants }: Input): Promise<Presence> {
  const [rows, reads, latestFromOthers] = await Promise.all([
    db.chatThreadPresence.findMany({ where: { threadKey }, select: { userId: true, deliveredAt: true, typingAt: true } }),
    kind === "case"
      ? db.matterChatRead.findMany({ where: { matterId }, select: { userId: true, lastReadAt: true } })
      : db.groupChatRead.findMany({ where: { organizationId }, select: { userId: true, lastReadAt: true } }),
    kind === "case"
      ? db.matterMessage.findFirst({ where: { matterId, authorId: { not: viewerId }, deletedAt: null }, orderBy: { createdAt: "desc" }, select: { createdAt: true } })
      : db.groupMessage.findFirst({ where: { organizationId, authorId: { not: viewerId }, deletedAt: null }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);

  const mine = rows.find((r) => r.userId === viewerId);
  if (latestFromOthers && (!mine?.deliveredAt || mine.deliveredAt < latestFromOthers.createdAt)) {
    const now = new Date();
    await db.chatThreadPresence.upsert({
      where: { userId_threadKey: { userId: viewerId, threadKey } },
      create: { userId: viewerId, threadKey, deliveredAt: now },
      update: { deliveredAt: now },
    });
  }

  const readBy = new Map(reads.map((r) => [r.userId, r.lastReadAt]));
  const presenceBy = new Map(rows.map((r) => [r.userId, r]));
  const others = participants.filter((p) => p.id !== viewerId);
  const cutoff = Date.now() - TYPING_WINDOW_MS;

  return {
    receipts: others.map((p) => ({
      userId: p.id,
      name: p.name,
      deliveredAt: presenceBy.get(p.id)?.deliveredAt?.toISOString() ?? null,
      readAt: readBy.get(p.id)?.toISOString() ?? null,
    })),
    typing: others.filter((p) => (presenceBy.get(p.id)?.typingAt?.getTime() ?? 0) > cutoff).map((p) => ({ id: p.id, name: p.name })),
  };
}

/** "…is typing" for a few seconds. */
export async function markTyping(userId: string, threadKey: string) {
  const now = new Date();
  await db.chatThreadPresence.upsert({
    where: { userId_threadKey: { userId, threadKey } },
    create: { userId, threadKey, typingAt: now },
    update: { typingAt: now },
  });
}

/** Sending a message ends "typing". */
export async function clearTyping(userId: string, threadKey: string) {
  await db.chatThreadPresence.updateMany({ where: { userId, threadKey, typingAt: { not: null } }, data: { typingAt: null } });
}
