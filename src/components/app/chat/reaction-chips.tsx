"use client";

import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import { cn } from "@/lib/utils";

/** Who reacted, as a short sentence for the tooltip and screen readers: "You, Agnes Nakato and 2 others". */
export function reactorSummary(users: { id: string; name: string }[], currentUserId: string): string {
  const names = users.map((u) => (u.id === currentUserId ? "You" : u.name));
  names.sort((a, b) => (a === "You" ? -1 : b === "You" ? 1 : 0));
  if (names.length <= 3) return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
}

/** The reactions under a message: one chip per emoji with its count; yours is highlighted, and a click adds or removes it. */
export function ReactionChips({
  reactions,
  currentUserId,
  onToggle,
  disabled = false,
  className,
}: {
  reactions: SerializedChatMessage["reactions"];
  currentUserId: string;
  onToggle: (emoji: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  if (reactions.length === 0) return null;
  return (
    <div className={cn("mt-1 flex flex-wrap gap-1", className)} data-testid="reactions">
      {reactions.map((r) => {
        const mine = r.users.some((u) => u.id === currentUserId);
        const who = reactorSummary(r.users, currentUserId);
        return (
          <button
            key={r.emoji}
            type="button"
            disabled={disabled}
            onClick={() => onToggle(r.emoji)}
            title={who}
            aria-label={`${r.emoji} ${r.users.length}: ${who}${mine ? ". Click to remove your reaction" : ""}`}
            aria-pressed={mine}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] leading-none transition-colors",
              mine ? "border-primary/50 bg-primary-soft text-text" : "border-border bg-surface text-text-muted hover:border-primary/40",
            )}
          >
            <span className="text-[14px]">{r.emoji}</span>
            <span className="font-medium tabular-nums">{r.users.length}</span>
          </button>
        );
      })}
    </div>
  );
}
