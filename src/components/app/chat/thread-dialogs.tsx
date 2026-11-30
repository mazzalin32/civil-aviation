"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Building2, Forward, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { previewText } from "@/lib/mentions";
import { formatDate } from "@/lib/time";
import { recipientState, type Receipt } from "@/lib/chat/receipts";
import { checkCanDeleteMessage } from "@/lib/chat/rules";
import { MAX_FORWARD_DESTINATIONS } from "@/lib/chat/rules";
import type { ForwardTargets } from "@/app/(app)/chat/message-actions";
import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import type { ThreadRef } from "@/lib/validation/chat-actions";
import type { ThreadApi } from "./thread-api";
import type { useChatThread } from "./use-chat-thread";

function Modal({ title, label, onClose, children }: { title: string; label: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 px-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={label} className="relative w-full max-w-md rounded-card border border-border bg-surface shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h3 className="m-0 text-[15px] font-semibold">{title}</h3>
          <button type="button" onClick={onClose} className="text-text-muted hover:text-text" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** WhatsApp-style delete: "for me" (just your view) or, when allowed, "for everyone" (a soft delete). */
function DeleteMessageDialog({
  message,
  canDeleteForEveryone,
  moderation,
  onForMe,
  onForEveryone,
  onClose,
}: {
  message: SerializedChatMessage;
  canDeleteForEveryone: boolean;
  moderation: boolean;
  onForMe: () => void;
  onForEveryone: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Delete message?" label="Delete message" onClose={onClose}>
      <div className="px-5 py-4 text-[13px]">
        <p className="m-0 mb-3 rounded-control border border-border bg-surface-muted px-3 py-2 text-text-muted">
          {message.body ? previewText(message.body, 160) : "Attachment"}
        </p>
        <p className="m-0 text-text-muted">
          <b className="text-text">Delete for me</b> removes it from your view only.
          {canDeleteForEveryone && (
            <>
              {" "}
              <b className="text-text">Delete for everyone</b> leaves &ldquo;This message was deleted&rdquo; in the thread. The original is kept for Admins and the audit trail.
            </>
          )}
        </p>
        {!canDeleteForEveryone && <p className="m-0 mt-2 text-text-muted">Only the author (for 15 minutes after sending) or an Admin can delete a message for everyone.</p>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="secondary" onClick={onForMe}>
          Delete for me
        </Button>
        {canDeleteForEveryone && (
          <Button variant="primary" onClick={onForEveryone} className="bg-danger hover:bg-danger/90">
            {moderation ? "Delete for everyone (moderation)" : "Delete for everyone"}
          </Button>
        )}
      </div>
    </Modal>
  );
}

const when = (iso: string | null) => (iso ? formatDate(new Date(iso), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null);

function InfoGroup({ title, people, time }: { title: string; people: Receipt[]; time: (r: Receipt) => string | null }) {
  if (people.length === 0) return null;
  return (
    <section className="mb-3 last:mb-0">
      <h4 className="m-0 mb-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">{title}</h4>
      <ul className="m-0 grid list-none gap-1 p-0">
        {people.map((r) => (
          <li key={r.userId} className="flex items-center justify-between gap-3 text-[13px]">
            <span className="truncate font-medium">{r.name}</span>
            <span className="shrink-0 text-[11.5px] text-text-muted tabular-nums">{time(r) ?? ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Message info" on your own message: who has read it, who has only received it, who hasn't yet. */
function MessageInfoDialog({ message, receipts, onClose }: { message: SerializedChatMessage; receipts: Receipt[]; onClose: () => void }) {
  const state = (r: Receipt) => recipientState(message.createdAt, r);
  const read = receipts.filter((r) => state(r) === "read");
  const delivered = receipts.filter((r) => state(r) === "delivered");
  const pending = receipts.filter((r) => state(r) === "pending");

  return (
    <Modal title="Message info" label="Message info" onClose={onClose}>
      <div className="px-5 py-4">
        <p className="m-0 mb-3 rounded-control border border-border bg-surface-muted px-3 py-2 text-[12.5px] text-text-muted">
          {message.body ? previewText(message.body, 140) : "Attachment"}
          <span className="mt-1 block text-[11px]">Sent {when(message.createdAt)}</span>
        </p>
        {receipts.length === 0 ? (
          <p className="m-0 text-[13px] text-text-muted">There is nobody else in this chat yet.</p>
        ) : (
          <>
            <InfoGroup title="Read by" people={read} time={(r) => `up to ${when(r.readAt)}`} />
            <InfoGroup title="Delivered to" people={delivered} time={(r) => when(r.deliveredAt)} />
            <InfoGroup title="Not yet received" people={pending} time={() => null} />
          </>
        )}
        <p className="m-0 mt-3 text-[11px] text-text-muted">&ldquo;Read&rdquo; means they have opened the chat since this was sent.</p>
      </div>
    </Modal>
  );
}

const keyOf = (ref: ThreadRef) => (ref.kind === "case" ? `case:${ref.matterId}` : "department");

/** Pick up to five conversations to forward a message into. */
function ForwardDialog({ api, message, onClose }: { api: ThreadApi; message: SerializedChatMessage; onClose: () => void }) {
  const [targets, setTargets] = useState<ForwardTargets | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ThreadRef[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .forwardTargets()
      .then((res) => {
        if (!live) return;
        if (res.error || !res.data) setError(res.error ?? "Couldn't load your chats.");
        else setTargets(res.data);
      })
      .catch(() => live && setError("Couldn't load your chats."));
    return () => {
      live = false;
    };
  }, [api]);

  const q = query.trim().toLowerCase();
  const cases = (targets?.cases ?? []).filter((c) => !q || c.title.toLowerCase().includes(q) || c.reference.toLowerCase().includes(q));
  const showDepartment = Boolean(targets?.department) && (!q || "department chat".includes(q));
  const isSelected = (ref: ThreadRef) => selected.some((s) => keyOf(s) === keyOf(ref));

  function toggle(ref: ThreadRef) {
    setSelected((prev) => {
      if (prev.some((s) => keyOf(s) === keyOf(ref))) return prev.filter((s) => keyOf(s) !== keyOf(ref));
      if (prev.length >= MAX_FORWARD_DESTINATIONS) {
        toast.error(`You can forward to at most ${MAX_FORWARD_DESTINATIONS} chats at once.`);
        return prev;
      }
      return [...prev, ref];
    });
  }

  async function submit() {
    setSending(true);
    try {
      const res = await api.forward(message.id, selected);
      if (res.error || !res.data) return void toast.error(res.error ?? "Couldn't forward the message.");
      const ok = res.data.results.filter((r) => r.ok);
      const failed = res.data.results.filter((r) => !r.ok);
      if (ok.length > 0) toast.success(`Forwarded to ${ok.map((r) => r.label).join(", ")}`);
      for (const f of failed) toast.error(`${f.label}: ${f.error ?? "not forwarded"}`);
      if (failed.length === 0) onClose();
    } catch {
      toast.error("Couldn't forward the message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal title="Forward message" label="Forward message" onClose={onClose}>
      <div className="px-5 pt-3">
        <p className="m-0 mb-2 rounded-control border border-border bg-surface-muted px-3 py-2 text-[12.5px] text-text-muted">
          {message.body ? previewText(message.body, 140) : "Attachment"}
        </p>
        <div className="flex items-center gap-2 rounded-control border border-border bg-surface-muted px-3 py-2">
          <Search className="size-4 text-text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search cases…"
            aria-label="Search chats"
            className="flex-1 border-0 bg-transparent text-sm text-text outline-none placeholder:text-text-muted"
            autoFocus
          />
        </div>
      </div>

      <div className="max-h-[300px] overflow-y-auto px-5 py-2">
        {error ? (
          <p className="py-6 text-center text-[13px] text-danger">{error}</p>
        ) : !targets ? (
          <p className="flex items-center justify-center gap-2 py-6 text-[13px] text-text-muted">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> Loading your chats…
          </p>
        ) : !showDepartment && cases.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-text-muted">No chats to forward to{q ? " match that" : ""}.</p>
        ) : (
          <ul className="m-0 grid list-none gap-1 p-0">
            {showDepartment && (
              <li>
                <TargetRow selected={isSelected({ kind: "department" })} onClick={() => toggle({ kind: "department" })} icon={<Building2 className="size-4 text-text-muted" />} title="Department chat" meta="Everyone in your organisation" />
              </li>
            )}
            {cases.map((c) => (
              <li key={c.id}>
                <TargetRow selected={isSelected({ kind: "case", matterId: c.id })} onClick={() => toggle({ kind: "case", matterId: c.id })} title={c.title} meta={c.reference} />
              </li>
            ))}
          </ul>
        )}
        {targets?.note && <p className="m-0 mt-2 text-[11.5px] text-text-muted">{targets.note}</p>}
      </div>

      <div className="flex items-center justify-between border-t border-border px-5 py-3">
        <span className="text-[12px] text-text-muted">{selected.length > 0 ? `${selected.length} selected` : "Choose where to send it"}</span>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={selected.length === 0 || sending}>
            <Forward className="size-4" />
            {sending ? "Forwarding…" : "Forward"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function TargetRow({ selected, onClick, icon, title, meta }: { selected: boolean; onClick: () => void; icon?: ReactNode; title: string; meta: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-control border px-3 py-2 text-left text-[13px] ${selected ? "border-primary bg-primary-soft" : "border-transparent hover:bg-surface-muted"}`}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-[11px] text-text-muted">{meta}</span>
      </span>
      {selected && <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium text-on-primary">Selected</span>}
    </button>
  );
}

/**
 * The dialogs a thread can open from a message's toolbar: delete and forward. Mount once per thread; it reads
 * which message is targeted from the thread hook.
 */
export function ThreadDialogs({
  thread,
  api,
  currentUserId,
  isAdmin,
  readOnly,
}: {
  thread: ReturnType<typeof useChatThread>;
  api: ThreadApi;
  currentUserId: string;
  isAdmin: boolean;
  readOnly: boolean;
}) {
  const del = thread.deleteTarget;
  const fwd = thread.forwardTarget;
  const info = thread.infoTarget;
  const close = () => {
    thread.setDeleteTarget(null);
    thread.setForwardTarget(null);
    thread.setInfoTarget(null);
  };

  return (
    <>
      {info && <MessageInfoDialog message={info} receipts={thread.receipts} onClose={close} />}
      {del && (
        <DeleteMessageDialog
          message={del}
          canDeleteForEveryone={checkCanDeleteMessage({ isAuthor: del.authorId === currentUserId, isAdmin, createdAt: del.createdAt, matterStatus: readOnly ? "CLOSED" : "OPEN" }).ok}
          moderation={isAdmin && del.authorId !== currentUserId}
          onForMe={() => {
            close();
            void thread.hideForMe(del.id);
          }}
          onForEveryone={() => {
            close();
            void thread.deleteMessage(del.id);
          }}
          onClose={close}
        />
      )}
      {fwd && <ForwardDialog api={api} message={fwd} onClose={close} />}
    </>
  );
}
