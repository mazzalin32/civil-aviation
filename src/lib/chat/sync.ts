import "server-only";
import { db } from "../db";
import { messageInclude, notHiddenFor, serializeMessage, type ChatViewer } from "./messages";
import { groupMessageInclude, groupNotHiddenFor, serializeGroupMessage } from "./department";
import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";

/**
 * Live chat without a held-open connection. The app runs as serverless functions — several instances,
 * each living a few minutes — so an in-memory "event bus" can only reach people connected to the very
 * instance that handled the post, and a long-lived stream ties up a function per open tab. Instead the
 * browser asks, every few seconds, "what changed in this thread since…": one indexed query on `updatedAt`,
 * which every post, edit, pin, delete and reaction bumps. The same call works from any instance, and a tab
 * that was asleep or offline simply asks with its old cursor and catches up on everything it missed.
 */

/** Most changed messages returned per call; a longer backlog is fetched with immediate follow-up calls. */
export const SYNC_LIMIT = 200;

export type SyncResult = {
  /** Created or changed since `since`, oldest change first. Includes edited, pinned, reacted-to and deleted messages. */
  messages: SerializedChatMessage[];
  /** The newest `updatedAt` returned (ISO), or `since` when nothing changed. Only used when `more` is true. */
  cursor: string;
  /** More changes exist beyond this batch: ask again straight away, from `cursor`. */
  more: boolean;
  /** The server's clock when this was answered (ISO). The client's next ask starts a little before it, so a change
   *  committed just after this query ran (its `updatedAt` stamped earlier) is still caught. */
  now: string;
};

/** `?since=` as a Date; anything missing or unreadable means "from the beginning". */
export function parseSince(raw: string | null): Date {
  const t = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(t) && t > 0 ? new Date(t) : new Date(0);
}

function toResult<T extends { updatedAt: Date }>(rows: T[], since: Date, now: Date, serialize: (row: T) => SerializedChatMessage): SyncResult {
  const more = rows.length > SYNC_LIMIT;
  const page = rows.slice(0, SYNC_LIMIT);
  const last = page[page.length - 1];
  return { messages: page.map(serialize), cursor: (last ? last.updatedAt : since).toISOString(), more, now: now.toISOString() };
}

/** Changes in one case's discussion since `since`. The caller has already checked access to the chat. */
export async function loadCaseChangesSince(matterId: string, since: Date, viewer: ChatViewer): Promise<SyncResult> {
  const now = new Date();
  const rows = await db.matterMessage.findMany({
    where: { AND: [{ matterId, updatedAt: { gt: since } }, notHiddenFor(viewer.id)] },
    include: messageInclude(viewer.id),
    orderBy: { updatedAt: "asc" },
    take: SYNC_LIMIT + 1,
  });
  return toResult(rows, since, now, (m) => serializeMessage(m, viewer));
}

/** Changes in an organisation's department channel since `since`. */
export async function loadDepartmentChangesSince(organizationId: string, since: Date, viewer: ChatViewer): Promise<SyncResult> {
  const now = new Date();
  const rows = await db.groupMessage.findMany({
    where: { AND: [{ organizationId, updatedAt: { gt: since } }, groupNotHiddenFor(viewer.id)] },
    include: groupMessageInclude(viewer.id),
    orderBy: { updatedAt: "asc" },
    take: SYNC_LIMIT + 1,
  });
  return toResult(rows, since, now, (m) => serializeGroupMessage(m, viewer));
}
