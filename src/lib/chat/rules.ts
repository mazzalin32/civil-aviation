/**
 * Chat business rules as pure functions — shared by the server actions (which enforce them) and
 * the chat UIs (which use them only to decide which buttons to show; the server is the authority).
 */

/** Authors can delete (and, once built, edit) their own message for this long (FLOWS §10 step 4). */
export const MESSAGE_EDIT_WINDOW_MINUTES = 15;

/** Messages loaded per page; older history loads on demand. */
export const MESSAGE_PAGE_SIZE = 50;

/** A closed matter's discussion is read-only (FLOWS §10 step 5). */
export const CLOSED_CHAT_MESSAGE = "This matter is closed — its discussion is read-only.";

export function isMatterChatReadOnly(status: string) {
  return status === "CLOSED";
}

export function withinEditWindow(createdAt: Date | string, now: Date = new Date()) {
  const created = typeof createdAt === "string" ? new Date(createdAt) : createdAt;
  return now.getTime() - created.getTime() <= MESSAGE_EDIT_WINDOW_MINUTES * 60_000;
}

export type DeleteCheck = { ok: true } | { ok: false; error: string };
export type EditCheck = DeleteCheck;

/** A message can be forwarded to at most this many conversations at once. */
export const MAX_FORWARD_DESTINATIONS = 5;

export type MatterConfidentiality = "NORMAL" | "CONFIDENTIAL" | "HIGHLY_CONFIDENTIAL";

/**
 * Where a message may be forwarded, by how confidential its source is. Case chats are limited to the
 * people on that case, so anything forwarded out of one widens its audience — keep it proportionate:
 * a Normal case's messages go anywhere you can chat; a Confidential case's only to other case chats (never the
 * organisation-wide department channel); a Highly Confidential case's nowhere. `null` = the department channel itself.
 */
export function forwardPolicy(source: MatterConfidentiality | null): { canForward: boolean; toDepartment: boolean; reason: string | null } {
  if (source === "HIGHLY_CONFIDENTIAL") return { canForward: false, toDepartment: false, reason: "Messages from a highly confidential case can't be forwarded." };
  if (source === "CONFIDENTIAL") return { canForward: true, toDepartment: false, reason: "Messages from a confidential case can only be forwarded to other case chats." };
  return { canForward: true, toDepartment: true, reason: null };
}

/** Characters of the original shown in a reply's quote. */
export const REPLY_SNIPPET_CHARS = 140;

/**
 * Who may edit a message: only its author, only within the edit window, never once the matter is
 * closed. Admins can delete for moderation but cannot put words in someone else's mouth.
 */
export function checkCanEditMessage(input: {
  isAuthor: boolean;
  createdAt: Date | string;
  matterStatus: string;
  now?: Date;
}): EditCheck {
  if (isMatterChatReadOnly(input.matterStatus)) return { ok: false, error: CLOSED_CHAT_MESSAGE };
  if (!input.isAuthor) return { ok: false, error: "You can only edit your own messages." };
  if (!withinEditWindow(input.createdAt, input.now)) {
    return { ok: false, error: `Messages can only be edited within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes of sending.` };
  }
  return { ok: true };
}

/**
 * Who may delete a message: its author for the first 15 minutes, or an Admin at any time
 * (moderation — the deletion is soft and audited either way). Nobody once the matter is closed.
 */
export function checkCanDeleteMessage(input: {
  isAuthor: boolean;
  isAdmin: boolean;
  createdAt: Date | string;
  matterStatus: string;
  now?: Date;
}): DeleteCheck {
  if (isMatterChatReadOnly(input.matterStatus)) return { ok: false, error: CLOSED_CHAT_MESSAGE };
  if (input.isAdmin) return { ok: true };
  if (!input.isAuthor) return { ok: false, error: "You can only delete your own messages." };
  if (!withinEditWindow(input.createdAt, input.now)) {
    return { ok: false, error: `Messages can only be deleted within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes of sending.` };
  }
  return { ok: true };
}
