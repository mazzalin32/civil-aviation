"use client";

import { useRef } from "react";
import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import { useVisiblePoll } from "../use-visible-poll";

/** Start each ask this far before the server's clock at the last answer. A change committed a moment after
 *  that answer (its `updatedAt` was stamped earlier, at the start of a slow transaction) is caught by the
 *  overlap; the thread merges by message id, so seeing a message twice is harmless. */
export const OVERLAP_MS = 15_000;

type SyncBody = { messages: SerializedChatMessage[]; cursor: string; more: boolean; now: string };

/**
 * Keeps one chat thread live: asks `url` (…/sync) "what changed since…" every few seconds while the tab is
 * visible and hands the changed messages — new, edited, pinned or deleted — to `onMessages`, which reports
 * whether any of them actually changed what is on screen. `initialSince` is the newest change already in the
 * thread when it opened (ISO; null = the thread was empty).
 */
export function useChatSync(url: string | null, initialSince: string | null, onMessages: (messages: SerializedChatMessage[]) => boolean) {
  const sinceRef = useRef<string | null>(initialSince);

  useVisiblePoll(
    async (signal) => {
      const since = sinceRef.current;
      const res = await fetch(`${url}${since ? `?since=${encodeURIComponent(since)}` : ""}`, { signal, cache: "no-store" });
      if (res.status === 401 || res.status === 403 || res.status === 404) return "stop"; // signed out, or no longer allowed in
      if (!res.ok) throw new Error(`sync ${res.status}`);
      const body = (await res.json()) as SyncBody;

      // A backlog continues exactly where this batch ended; otherwise the next ask starts a little before "now".
      sinceRef.current = body.more ? body.cursor : new Date(Date.parse(body.now) - OVERLAP_MS).toISOString();
      if (body.messages.length === 0) return "idle";
      const changed = onMessages(body.messages);
      return body.more ? "more" : changed ? "changed" : "idle";
    },
    { activeMs: 3000, idleMs: 8000, enabled: Boolean(url) },
  );
}
