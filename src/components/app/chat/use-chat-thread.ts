"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { toast, withToast } from "@/components/ui/toast";
import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import { NOTIFICATIONS_CHANGED_EVENT } from "@/lib/notifications/links";
import { findFirstUnreadId, messageChanged, newestChange } from "./chat-utils";
import type { ThreadApi } from "./thread-api";
import { useChatSync } from "./use-chat-sync";

type Options = {
  /** What this thread does on the server (case or department). Must be referentially stable. */
  api: ThreadApi;
  currentUserId: string;
  /** How far the reader had read before opening (ISO); messages from others after it are "new". */
  lastReadAt: string;
  /** Called once the thread has been marked read (the hub uses it to clear that conversation's badge). */
  onRead?: () => void;
  initial: { messages: SerializedChatMessage[]; hasMoreEarlier: boolean; cursor: string | null };
  /** An empty element after the last message; scrolled into view when new messages arrive. */
  endRef: RefObject<HTMLElement | null>;
  /** A message to scroll to and briefly tint once on arrival (deep link from a notification). */
  highlightMessageId?: string | null;
  /** Called for every message that arrives live — the Chat hub uses it to refresh its conversation list. */
  onIncomingMessage?: (msg: SerializedChatMessage) => void;
};

/**
 * Everything one chat thread needs on the client, shared by the Chat hub (case threads and the
 * department channel) and the Discussion tab:
 * the message list, live updates, "load earlier" paging (keeping the reader's place), auto-scroll to
 * the newest message, the one-off highlight, and pin / delete actions.
 */
export function useChatThread({ api, currentUserId, lastReadAt, onRead, initial, endRef, highlightMessageId = null, onIncomingMessage }: Options) {
  const [messages, setMessages] = useState(initial.messages);
  const [hasMore, setHasMore] = useState(initial.hasMoreEarlier);
  const [cursor, setCursor] = useState(initial.cursor);
  const [loadingEarlier, setLoadingEarlier] = useState(false);

  // Loading older history prepends messages; that must not yank the view to the bottom.
  const skipAutoScrollRef = useRef(false);
  // Where "New messages" goes: fixed when the thread opens, so it stays put while you read.
  const [firstUnreadId] = useState(() => findFirstUnreadId(initial.messages, currentUserId, lastReadAt));
  // On arrival scroll to the linked message, else to the first unread, else to the newest.
  const pendingScrollRef = useRef<string | null>(highlightMessageId ? `msg-${highlightMessageId}` : firstUnreadId ? "new-messages-divider" : null);
  const [highlightedId, setHighlightedId] = useState<string | null>(highlightMessageId);

  const onIncomingRef = useRef(onIncomingMessage);
  const onReadRef = useRef(onRead);
  useEffect(() => {
    onIncomingRef.current = onIncomingMessage;
    onReadRef.current = onRead;
  });

  const markRead = useCallback(() => {
    api
      .markRead()
      .then(() => {
        onReadRef.current?.();
        window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT)); // the bell clears this thread's entries
      })
      .catch(() => {});
  }, [api]);

  // Opening the thread reads it; so does coming back to the tab while it is open.
  useEffect(() => {
    const readIfVisible = () => {
      if (document.visibilityState === "visible") markRead();
    };
    readIfVisible();
    document.addEventListener("visibilitychange", readIfVisible);
    return () => document.removeEventListener("visibilitychange", readIfVisible);
  }, [markRead]);

  // Which messages this thread has already seen — so a message the poll returns again (the overlap window, or our
  // own post that also came back from the action) is recognised, and only genuinely new ones count as "arriving".
  const knownRef = useRef(new Set(initial.messages.map((m) => m.id)));
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  });

  /** Adds a message unless it's already there (our own post arrives both from the action and the poll). */
  const addMessage = useCallback((msg: SerializedChatMessage) => {
    knownRef.current.add(msg.id);
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
  }, []);

  const replaceMessage = useCallback((msg: SerializedChatMessage) => {
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
  }, []);

  // Live updates: the poll hands over everything that changed since last time — new messages, edits, pins,
  // deletions. Returns whether anything on screen changed (a quiet thread then polls less often).
  const handleSync = useCallback(
    (incoming: SerializedChatMessage[]) => {
      const arrived = incoming.filter((m) => !knownRef.current.has(m.id));
      for (const m of arrived) knownRef.current.add(m.id);

      // Is anything on screen going to change? (Decided here, not inside the state updater, which React may run later.)
      const onScreen = new Map(messagesRef.current.map((m) => [m.id, m]));
      const changed = arrived.length > 0 || incoming.some((m) => {
        const cur = onScreen.get(m.id);
        return cur !== undefined && messageChanged(cur, m);
      });

      setMessages((prev) => {
        const byId = new Map(incoming.map((m) => [m.id, m]));
        let touched = false;
        const next = prev.map((m) => {
          const n = byId.get(m.id);
          if (n && messageChanged(m, n)) {
            touched = true;
            return n;
          }
          return m;
        });
        const have = new Set(prev.map((m) => m.id));
        const added = incoming.filter((m) => !have.has(m.id));
        if (!touched && added.length === 0) return prev;
        return added.length === 0 ? next : [...next, ...added].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      });

      // Someone else's message landing while you are looking at the thread is read as it lands.
      let notify = false;
      for (const m of arrived) {
        if (m.deletedAt) continue; // arrived already deleted: nothing to announce
        onIncomingRef.current?.(m);
        if (m.authorId !== currentUserId) notify = true;
      }
      if (notify && document.visibilityState === "visible") markRead();
      return changed;
    },
    [currentUserId, markRead],
  );

  useChatSync(api.syncUrl, newestChange(initial.messages), handleSync);

  // Scroll to the newest message when one arrives — or, once, to the message a notification linked to.
  useEffect(() => {
    if (skipAutoScrollRef.current) {
      skipAutoScrollRef.current = false;
      return;
    }
    const pending = pendingScrollRef.current;
    const target = pending ? document.getElementById(pending) : null;
    if (target) {
      pendingScrollRef.current = null;
      target.scrollIntoView({ block: pending === "new-messages-divider" ? "start" : "center" });
      if (!highlightMessageId) return;
      const t = setTimeout(() => setHighlightedId(null), 3500);
      return () => clearTimeout(t);
    }
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, endRef, highlightMessageId]);

  /** `el` is the element that scrolls the thread; pass null when the whole page scrolls (the Discussion tab). */
  async function loadEarlier(el: HTMLElement | null) {
    if (!cursor || loadingEarlier) return;
    setLoadingEarlier(true);
    // Remember where the reader is so prepending history doesn't move what they were looking at.
    const prevHeight = el ? el.scrollHeight : document.documentElement.scrollHeight;
    const prevTop = el ? el.scrollTop : window.scrollY;
    try {
      const res = await api.loadEarlier(cursor);
      if (res.error || !res.data) return void toast.error(res.error ?? "Could not load earlier messages.");
      const page = res.data;
      skipAutoScrollRef.current = true;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (el) el.scrollTop = prevTop + (el.scrollHeight - prevHeight);
          else window.scrollTo({ top: prevTop + (document.documentElement.scrollHeight - prevHeight) });
        }),
      );
      for (const m of page.messages) knownRef.current.add(m.id);
      setMessages((prev) => {
        const have = new Set(prev.map((m) => m.id));
        return [...page.messages.filter((m) => !have.has(m.id)), ...prev];
      });
      setHasMore(page.hasMore);
      if (page.cursor) setCursor(page.cursor);
    } catch {
      toast.error("Could not load earlier messages.");
    } finally {
      setLoadingEarlier(false);
    }
  }

  async function togglePin(messageId: string, isPinned: boolean) {
    if (!api.pin) return; // pinning is for case threads only
    await withToast(api.pin(messageId, isPinned), "Pin updated");
  }

  /** Saves an edit; resolves true on success so the editor can close. */
  async function editMessage(messageId: string, body: string): Promise<boolean> {
    const res = await withToast(api.edit(messageId, body), "Message updated");
    if (res?.data) replaceMessage(res.data);
    return Boolean(res?.data);
  }

  async function deleteMessage(messageId: string) {
    if (!window.confirm("Delete this message? It will be hidden from the thread.")) return;
    await withToast(api.remove(messageId), "Message deleted");
  }

  return {
    messages,
    addMessage,
    hasMore,
    loadingEarlier,
    loadEarlier,
    highlightedId,
    togglePin,
    deleteMessage,
    editMessage,
    firstUnreadId,
  };
}
