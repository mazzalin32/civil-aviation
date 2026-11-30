"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { ALL_EMOJIS, EMOJI_CATEGORIES } from "./emoji-data";

const RECENT_KEY = "caa:recent-emoji";
const MAX_RECENT = 16;

function loadRecent(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((e): e is string => typeof e === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function remember(emoji: string) {
  try {
    const next = [emoji, ...loadRecent().filter((e) => e !== emoji)].slice(0, MAX_RECENT);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — recents just won't persist */
  }
}

/**
 * The emoji panel: search, recents, and categories. Anchored by its caller (give it a `relative` parent);
 * closes on Escape or a click outside. Picking calls `onPick` and closes it.
 */
export function EmojiPicker({
  onPick,
  onClose,
  className,
  style,
}: {
  onPick: (emoji: string) => void;
  onClose: () => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [query, setQuery] = useState("");
  const [recent] = useState<string[]>(() => (typeof window === "undefined" ? [] : loadRecent()));
  const [category, setCategory] = useState(recent.length > 0 ? "recent" : EMOJI_CATEGORIES[0].id);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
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

  const q = query.trim().toLowerCase();
  const shown = useMemo<readonly string[]>(() => {
    if (q) return ALL_EMOJIS.filter(([, words]) => words.includes(q)).map(([e]) => e);
    if (category === "recent") return recent;
    return EMOJI_CATEGORIES.find((c) => c.id === category)?.emojis.map(([e]) => e) ?? [];
  }, [q, category, recent]);

  function pick(emoji: string) {
    remember(emoji);
    onPick(emoji);
    onClose();
  }

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Emoji picker"
      style={style}
      className={cn("z-40 w-[304px] rounded-card border border-border bg-surface p-2 shadow-pop", className)}
    >
      <div className="mb-2 flex items-center gap-2 rounded-control border border-border bg-surface-muted px-2.5 py-1.5">
        <Search className="size-3.5 shrink-0 text-text-muted" />
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search emoji"
          aria-label="Search emoji"
          className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-text outline-none placeholder:text-text-muted"
        />
      </div>

      {!q && (
        <div className="mb-1.5 flex items-center gap-0.5 border-b border-border pb-1.5" role="tablist" aria-label="Emoji categories">
          {recent.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={category === "recent"}
              title="Recently used"
              onClick={() => setCategory("recent")}
              className={cn("grid size-7 place-items-center rounded-md text-[15px]", category === "recent" ? "bg-primary-soft" : "hover:bg-surface-muted")}
            >
              🕘
            </button>
          )}
          {EMOJI_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={category === c.id}
              title={c.label}
              onClick={() => setCategory(c.id)}
              className={cn("grid size-7 place-items-center rounded-md text-[15px]", category === c.id ? "bg-primary-soft" : "hover:bg-surface-muted")}
            >
              {c.icon}
            </button>
          ))}
        </div>
      )}

      <div className="h-[196px] overflow-y-auto">
        {shown.length === 0 ? (
          <p className="m-0 px-2 py-6 text-center text-[12px] text-text-muted">{q ? "No emoji match that." : "Nothing here yet."}</p>
        ) : (
          <div className="grid grid-cols-8 gap-0.5">
            {shown.map((e) => (
              <button key={e} type="button" onClick={() => pick(e)} aria-label={e} className="grid size-8 place-items-center rounded-md text-[19px] hover:bg-surface-muted">
                {e}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
