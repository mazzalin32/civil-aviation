"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Forward, Info, Pencil, Pin, PinOff, Plus, Reply, Smile, Star, Trash2 } from "lucide-react";
import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import { QUICK_REACTIONS } from "@/lib/chat/emoji";
import { cn } from "@/lib/utils";
import { EmojiPicker } from "./emoji-picker";

type Panel = "quick" | "full" | null;
type Pos = { top: number; left: number };

const PANEL_SIZE = { quick: { w: 292, h: 52 }, full: { w: 304, h: 312 } } as const;

/** Where a floating panel goes: below the button, flipped above when there's no room, kept on screen. */
function placeFor(button: HTMLElement, panel: "quick" | "full"): Pos {
  const r = button.getBoundingClientRect();
  const { w, h } = PANEL_SIZE[panel];
  const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
  const below = r.bottom + 6;
  const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : below;
  return { top, left };
}

function ToolButton({
  title,
  onClick,
  danger,
  pressed,
  children,
  buttonRef,
}: {
  title: string;
  onClick: () => void;
  danger?: boolean;
  pressed?: boolean;
  children: ReactNode;
  buttonRef?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      // mousedown stops here so an open emoji panel's click-outside handler doesn't close it just before this click reopens it
      onMouseDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className={cn("rounded p-1 text-text-muted", danger ? "hover:bg-danger-soft hover:text-danger" : "hover:bg-surface-muted hover:text-text", pressed && "text-warning")}
    >
      {children}
    </button>
  );
}

/**
 * The actions on one message — react, reply, forward, star, edit, pin, delete — shared by the Chat hub's row and the
 * Discussion tab's bubble (`variant` only changes where it sits). Each action is shown only when allowed; the server
 * is still the authority on every one of them.
 */
export function MessageToolbar({
  message: m,
  variant,
  readOnly,
  canEdit,
  canPin,
  canForward,
  onReact,
  onReply,
  onEdit,
  onPin,
  onStar,
  onForward,
  onDelete,
  onInfo,
}: {
  message: SerializedChatMessage;
  variant: "hub" | "tab";
  readOnly: boolean;
  canEdit: boolean;
  canPin: boolean;
  canForward: boolean;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onEdit: () => void;
  onPin: () => void;
  onStar: () => void;
  onForward: () => void;
  onDelete: () => void;
  /** "Message info" — given only for your own messages. */
  onInfo?: () => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [pos, setPos] = useState<Pos>({ top: 0, left: 0 });
  const reactRef = useRef<HTMLButtonElement>(null);

  function openPanel(next: Panel) {
    if (next && reactRef.current) setPos(placeFor(reactRef.current, next));
    setPanel(next);
  }
  const close = () => setPanel(null);

  return (
    <div
      className={cn(
        "transition-opacity focus-within:opacity-100 [@media(hover:none)]:opacity-100",
        variant === "hub"
          ? "absolute right-2 top-2 flex items-center gap-0.5 rounded-md border border-border/60 bg-surface px-1 py-0.5 shadow-xs"
          : "mt-0.5 flex gap-1",
        panel ? "opacity-100" : "opacity-0 group-hover:opacity-100",
      )}
    >
      <ToolButton title="React" buttonRef={reactRef} onClick={() => openPanel(panel ? null : "quick")}>
        <Smile className="size-3.5" />
      </ToolButton>
      {!readOnly && (
        <ToolButton title="Reply" onClick={onReply}>
          <Reply className="size-3.5" />
        </ToolButton>
      )}
      {canForward && (
        <ToolButton title="Forward" onClick={onForward}>
          <Forward className="size-3.5" />
        </ToolButton>
      )}
      <ToolButton title={m.starred ? "Unstar message" : "Star message"} pressed={m.starred} onClick={onStar}>
        <Star className={cn("size-3.5", m.starred && "fill-current")} />
      </ToolButton>
      {onInfo && (
        <ToolButton title="Message info" onClick={onInfo}>
          <Info className="size-3.5" />
        </ToolButton>
      )}
      {canEdit && (
        <ToolButton title="Edit message" onClick={onEdit}>
          <Pencil className="size-3.5" />
        </ToolButton>
      )}
      {canPin && !readOnly && (
        <ToolButton title={m.isPinned ? "Unpin" : "Pin"} onClick={onPin}>
          {m.isPinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
        </ToolButton>
      )}
      <ToolButton title="Delete message" danger onClick={onDelete}>
        <Trash2 className="size-3.5" />
      </ToolButton>

      {panel === "quick" &&
        createPortal(
          <QuickReactions
            pos={pos}
            onPick={(emoji) => {
              onReact(emoji);
              close();
            }}
            onMore={() => openPanel("full")}
            onClose={close}
          />,
          document.body,
        )}
      {panel === "full" && createPortal(<EmojiPicker className="fixed" style={{ top: pos.top, left: pos.left }} onPick={onReact} onClose={close} />, document.body)}
    </div>
  );
}

/** The six one-tap reactions, plus "more" for the full picker. */
function QuickReactions({ pos, onPick, onMore, onClose }: { pos: Pos; onPick: (emoji: string) => void; onMore: () => void; onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);

  // Close on a click outside or Escape.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Choose a reaction"
      style={{ top: pos.top, left: pos.left }}
      className="fixed z-50 flex items-center gap-0.5 rounded-full border border-border bg-surface px-1.5 py-1 shadow-pop"
    >
      {QUICK_REACTIONS.map((e) => (
        <button
          key={e}
          type="button"
          onClick={() => onPick(e)}
          aria-label={`React ${e}`}
          className="grid size-8 place-items-center rounded-full text-[19px] transition-transform hover:scale-125 hover:bg-surface-muted"
        >
          {e}
        </button>
      ))}
      <button
        type="button"
        onClick={onMore}
        aria-label="More emoji"
        title="More emoji"
        className="grid size-8 place-items-center rounded-full text-text-muted hover:bg-surface-muted hover:text-text"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}
