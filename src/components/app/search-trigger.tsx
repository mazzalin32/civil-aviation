"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, FileSignature, FileText, Loader2, Search } from "lucide-react";
import { quickSearch, type SearchHit } from "@/lib/search-actions";
import { cn } from "@/lib/utils";

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

const ICONS = { case: Briefcase, contract: FileSignature, document: FileText } as const;
const LABELS = { case: "Case", contract: "Contract", document: "Document" } as const;

/** Global search: the top-bar box, and Ctrl K / ⌘K from anywhere. Enter on a typed query with
 *  nothing highlighted opens the full case list filtered by it. */
export function SearchTrigger() {
  // Server render assumes Windows (UCAA's machines); the client corrects it for Macs.
  const mac = useSyncExternalStore(
    () => () => {},
    isMac,
    () => false,
  );
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  function close() {
    setOpen(false);
    setQuery("");
    setHits([]);
    setActive(0);
  }

  function search(value: string) {
    setQuery(value);
    setActive(0);
    const q = value.trim();
    if (q.length < 2) return setHits([]);
    const mine = ++seq.current;
    startTransition(async () => {
      const result = await quickSearch(q);
      if (mine === seq.current) setHits(result); // ignore answers to an older query
    });
  }

  function go(href: string) {
    close();
    router.push(href);
  }

  function onInputKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(hits.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (hits[active]) go(hits[active].href);
      else if (query.trim()) go(`/cases?q=${encodeURIComponent(query.trim())}`);
    }
  }

  const q = query.trim();

  return (
    <>
      {/* Phones: the box doesn't fit the top bar, so an icon opens the same search. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search"
        className="grid size-10 place-items-center rounded-control border border-border bg-surface text-text-muted md:hidden"
      >
        <Search className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search cases, contracts and documents"
        className="hidden w-[220px] items-center gap-2 rounded-control border border-transparent bg-surface-muted px-3 py-2 text-left text-text-muted transition-colors hover:border-border md:flex"
      >
        <Search className="size-4" />
        <span className="flex-1">Search</span>
        <kbd className="rounded-md border border-border bg-surface px-1.5 font-sans text-xs">{mac ? "⌘K" : "Ctrl K"}</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
          <div className="absolute inset-0 bg-text/30" onClick={close} />
          <div role="dialog" aria-modal="true" aria-label="Search" className="relative w-full max-w-[560px] overflow-hidden rounded-card border border-border bg-surface shadow-pop">
            <div className="flex items-center gap-2 border-b border-border px-4">
              {pending ? <Loader2 className="size-4 shrink-0 animate-spin text-text-muted motion-reduce:animate-none" /> : <Search className="size-4 shrink-0 text-text-muted" />}
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={onInputKey}
                placeholder="Search by title, reference, court or ECCMIS number, party, file name…"
                aria-label="Search"
                className="h-12 w-full bg-transparent text-[14px] text-text outline-none placeholder:text-text-muted"
              />
              <kbd className="rounded-md border border-border px-1.5 text-[11px] text-text-muted">Esc</kbd>
            </div>

            <div className="max-h-[50vh] overflow-y-auto p-2">
              {q.length < 2 ? (
                <p className="m-0 px-3 py-6 text-center text-[13px] text-text-muted">Type at least two characters.</p>
              ) : hits.length === 0 ? (
                <p className="m-0 px-3 py-6 text-center text-[13px] text-text-muted">
                  {pending ? "Searching…" : "Nothing matches that. Press Enter to search the full case list."}
                </p>
              ) : (
                <ul className="m-0 list-none p-0" role="listbox" aria-label="Results">
                  {hits.map((h, i) => {
                    const Icon = ICONS[h.kind];
                    return (
                      <li key={`${h.kind}-${h.id}`} role="option" aria-selected={i === active}>
                        <button
                          type="button"
                          onMouseEnter={() => setActive(i)}
                          onClick={() => go(h.href)}
                          className={cn("flex w-full items-center gap-3 rounded-control px-3 py-2 text-left", i === active ? "bg-primary-soft" : "hover:bg-surface-muted")}
                        >
                          <Icon className={cn("size-4 shrink-0", i === active ? "text-primary" : "text-text-muted")} strokeWidth={1.8} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-medium text-text">{h.title}</span>
                            <span className="block truncate text-[12px] text-text-muted">{h.meta}</span>
                          </span>
                          <span className="shrink-0 text-[11px] text-text-muted">{LABELS[h.kind]}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
