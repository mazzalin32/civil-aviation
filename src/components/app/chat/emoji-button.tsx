"use client";

import { useState, type RefObject } from "react";
import { Smile } from "lucide-react";
import { EmojiPicker } from "./emoji-picker";

/** Composer button: opens the emoji panel above it and inserts the pick at the cursor of the message box. */
export function EmojiButton({
  textareaRef,
  className,
  iconClassName = "size-4",
  align = "left",
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  className: string;
  iconClassName?: string;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);

  function insert(emoji: string) {
    const box = textareaRef.current;
    if (!box) return;
    const start = box.selectionStart ?? box.value.length;
    const end = box.selectionEnd ?? start;
    box.setRangeText(emoji, start, end, "end");
    box.focus();
  }

  return (
    <span className="relative inline-flex">
      {/* mousedown stops here so the panel's click-outside handler doesn't close it just before this click reopens it */}
      <button type="button" onMouseDown={(e) => e.stopPropagation()} onClick={() => setOpen((v) => !v)} className={className} title="Emoji" aria-label="Insert emoji" aria-expanded={open}>
        <Smile className={iconClassName} />
      </button>
      {open && <EmojiPicker onPick={insert} onClose={() => setOpen(false)} className={`absolute bottom-full mb-2 ${align === "right" ? "right-0" : "left-0"}`} />}
    </span>
  );
}
