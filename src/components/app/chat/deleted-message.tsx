"use client";

import { useState } from "react";
import { Ban } from "lucide-react";
import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import { MentionText } from "./mention-text";
import { formatDate } from "@/lib/time";

/**
 * What a deleted message leaves behind: a placeholder so the conversation still makes sense. Messages are
 * never hard-deleted (legal record), so an Admin can still open the original — everyone else's browser never
 * receives the words at all.
 */
export function DeletedMessage({ message: m, isAdmin }: { message: SerializedChatMessage; isAdmin: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="my-0.5 text-[12.5px] text-text-muted" data-testid="deleted-message">
      <span className="inline-flex items-center gap-1.5 italic">
        <Ban className="size-3.5" strokeWidth={1.8} /> This message was deleted
        {m.deletedAt && <span className="not-italic text-[11px]"> · {formatDate(new Date(m.deletedAt), { hour: "numeric", minute: "2-digit" })}</span>}
      </span>
      {isAdmin && m.body && (
        <>
          <button type="button" onClick={() => setShown((v) => !v)} className="ml-2 text-[11px] font-medium text-primary hover:underline">
            {shown ? "Hide original" : "Show original"}
          </button>
          {shown && (
            <p className="m-0 mt-1 rounded-control border border-dashed border-border bg-surface-muted px-2.5 py-1.5 whitespace-pre-wrap text-text">
              <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-text-muted">Original — visible to Admins only · {m.authorName}</span>
              <MentionText text={m.body} variant="chip" />
            </p>
          )}
        </>
      )}
    </div>
  );
}
