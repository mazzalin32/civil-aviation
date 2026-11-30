"use client";

import { Star, X } from "lucide-react";
import { MentionText } from "./mention-text";
import { formatDate } from "@/lib/time";
import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import { cn } from "@/lib/utils";

/** The messages you starred in this conversation (private to you), newest first; click one to jump to it. */
export function StarredDrawer({
  starred,
  onUnstar,
  onJump,
  onClose,
  className,
}: {
  starred: SerializedChatMessage[];
  onUnstar: (messageId: string) => void;
  onJump: (messageId: string) => void;
  onClose: () => void;
  className?: string;
}) {
  const ordered = [...starred].reverse();
  return (
    <div className={cn("rounded-card border border-border bg-surface-muted/40 px-5 py-3", className)} data-testid="starred-drawer">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-text">
        <span className="flex items-center gap-1.5 uppercase tracking-wider text-[11px]">
          <Star className="size-3 fill-current text-warning" /> Starred messages ({starred.length})
        </span>
        <button type="button" onClick={onClose} className="text-text-muted hover:text-text" aria-label="Close starred messages">
          <X className="size-3.5" />
        </button>
      </div>
      {ordered.length === 0 ? (
        <p className="m-0 text-xs text-text-muted">Nothing starred here. Star a message to find it again quickly — only you see your stars.</p>
      ) : (
        <ul className="m-0 grid max-h-44 list-none gap-2 overflow-y-auto p-0 pr-1">
          {ordered.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-2 rounded-md border border-border/60 bg-surface p-2 text-xs shadow-2xs">
              <button type="button" onClick={() => onJump(m.id)} className="min-w-0 flex-1 text-left" title="Go to message">
                <span className="m-0 line-clamp-2 block whitespace-pre-wrap text-text">
                  {m.body ? <MentionText text={m.body} variant="chip" /> : "Attachment"}
                </span>
                <span className="mt-0.5 block text-[10px] text-text-muted">
                  {m.authorName} · {formatDate(new Date(m.createdAt), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </span>
              </button>
              <button type="button" onClick={() => onUnstar(m.id)} className="p-0.5 text-warning hover:text-text-muted" title="Unstar">
                <Star className="size-3 fill-current" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
