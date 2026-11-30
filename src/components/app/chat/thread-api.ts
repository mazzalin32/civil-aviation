import {
  deleteCaseMessage,
  editCaseMessage,
  loadEarlierCaseMessages,
  markCaseChatRead,
  postCaseMessage,
  togglePinCaseMessage,
  type ActionResult,
  type SerializedChatMessage,
} from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import {
  deleteDepartmentMessage,
  editDepartmentMessage,
  loadEarlierDepartmentMessages,
  markDepartmentChatRead,
  postDepartmentMessage,
} from "@/app/(app)/chat/department-actions";
import {
  forwardMessage,
  getForwardTargets,
  hideMessageForMe,
  setStarred,
  setTyping,
  toggleReaction,
  type ForwardResult,
  type ForwardTargets,
} from "@/app/(app)/chat/message-actions";
import type { MessagePage } from "@/lib/chat/messages";
import type { ThreadRef } from "@/lib/validation/chat-actions";

/** What the composer hands over to be sent. */
export type OutgoingMessage = {
  body: string;
  replyToId: string | null;
  files: File[];
  linkedDocIds: string[];
};

/**
 * Everything a chat thread does on the server, as one object, so the same thread and composer code
 * runs for a case discussion and for the department channel. Build one with `useMemo` (it must be stable).
 */
export type ThreadApi = {
  /** Which conversation this is (for the actions shared by both kinds). */
  thread: ThreadRef;
  /** "What changed since…" for this thread — polled every few seconds (see lib/chat/sync.ts). */
  syncUrl: string;
  post: (msg: OutgoingMessage) => Promise<ActionResult<SerializedChatMessage>>;
  edit: (messageId: string, body: string) => Promise<ActionResult<SerializedChatMessage>>;
  /** Delete for everyone (the author for a few minutes, or an Admin): a soft delete. */
  remove: (messageId: string) => Promise<ActionResult>;
  loadEarlier: (before: string) => Promise<ActionResult<MessagePage>>;
  markRead: () => Promise<ActionResult>;
  /** Pinning exists for case threads only. */
  pin?: (messageId: string, isPinned: boolean) => Promise<ActionResult>;
  /** Add your reaction, or take it back. */
  react: (messageId: string, emoji: string) => Promise<ActionResult<{ reactions: SerializedChatMessage["reactions"] }>>;
  star: (messageId: string, starred: boolean) => Promise<ActionResult<{ starred: boolean }>>;
  /** "Delete for me". */
  hide: (messageId: string) => Promise<ActionResult>;
  forwardTargets: () => Promise<ActionResult<ForwardTargets>>;
  forward: (messageId: string, destinations: ThreadRef[]) => Promise<ActionResult<{ results: ForwardResult[] }>>;
  /** Tell the others you are typing (call at most every few seconds). */
  typing: () => Promise<ActionResult>;
};

function sharedActions(thread: ThreadRef): Pick<ThreadApi, "thread" | "react" | "star" | "hide" | "forwardTargets" | "forward" | "typing"> {
  return {
    thread,
    typing: () => setTyping({ thread }),
    react: (messageId, emoji) => toggleReaction({ thread, messageId, emoji }),
    star: (messageId, starred) => setStarred({ thread, messageId, starred }),
    hide: (messageId) => hideMessageForMe({ thread, messageId }),
    forwardTargets: () => getForwardTargets({ thread }),
    forward: (messageId, destinations) => forwardMessage({ source: thread, messageId, destinations }),
  };
}

export function caseThreadApi(matterId: string): ThreadApi {
  return {
    ...sharedActions({ kind: "case", matterId }),
    syncUrl: `/api/cases/${matterId}/chat/sync`,
    post: ({ body, replyToId, files, linkedDocIds }) => {
      const fd = new FormData();
      fd.append("matterId", matterId);
      fd.append("body", body);
      if (linkedDocIds.length > 0) fd.append("attachedDocumentIds", JSON.stringify(linkedDocIds));
      if (replyToId) fd.append("replyToId", replyToId);
      for (const file of files) fd.append("files", file);
      return postCaseMessage(fd);
    },
    edit: (messageId, body) => editCaseMessage({ matterId, messageId, body }),
    remove: (messageId) => deleteCaseMessage({ matterId, messageId }),
    loadEarlier: (before) => loadEarlierCaseMessages({ matterId, before }),
    markRead: () => markCaseChatRead(matterId),
    pin: (messageId, isPinned) => togglePinCaseMessage({ matterId, messageId, isPinned }),
  };
}

export function departmentThreadApi(): ThreadApi {
  return {
    ...sharedActions({ kind: "department" }),
    syncUrl: "/api/chat/department/sync",
    post: ({ body, replyToId }) => postDepartmentMessage({ body, replyToId }),
    edit: (messageId, body) => editDepartmentMessage({ messageId, body }),
    remove: (messageId) => deleteDepartmentMessage({ messageId }),
    loadEarlier: (before) => loadEarlierDepartmentMessages({ before }),
    markRead: () => markDepartmentChatRead(),
  };
}
