"use client";

import { useState } from "react";
import { Pin, Star } from "lucide-react";
import { Avatar } from "@/components/app/avatar";
import { AttachmentChip } from "@/components/app/chat/attachment-chip";
import { DeletedMessage } from "@/components/app/chat/deleted-message";
import { ForwardedLabel } from "@/components/app/chat/forwarded-label";
import { InlineEditor } from "@/components/app/chat/inline-editor";
import { MentionText } from "@/components/app/chat/mention-text";
import { MessageTicks } from "@/components/app/chat/message-ticks";
import { MessageToolbar } from "@/components/app/chat/message-toolbar";
import type { ReceiptStatus } from "@/lib/chat/receipts";
import { ReactionChips } from "@/components/app/chat/reaction-chips";
import { ReplyQuote } from "@/components/app/chat/reply";
import { serializeMentions } from "@/components/app/chat/chat-utils";
import type { PreviewFile } from "@/components/app/file-preview-modal";
import { checkCanEditMessage } from "@/lib/chat/rules";
import { mentionsToHandles } from "@/lib/mentions";
import { formatDate } from "@/lib/time";
import type { SerializedChatMessage } from "./discussion-actions";

/** One message in the case Discussion tab: a bubble (yours on the right) with reactions and hover actions. */
export function TabMessageBubble({
  message: m,
  currentUserId,
  mine,
  canPin,
  canForward,
  readOnly,
  isAdmin,
  onPin,
  onDelete,
  onReply,
  onEdit,
  onReact,
  onStar,
  onForward,
  onInfo,
  receiptStatus,
  onPreview,
}: {
  message: SerializedChatMessage;
  currentUserId: string;
  mine: boolean;
  canPin: boolean;
  canForward: boolean;
  readOnly: boolean;
  isAdmin: boolean;
  onPin: (messageId: string, isPinned: boolean) => void;
  /** Opens the delete dialog (for me / for everyone). */
  onDelete: (message: SerializedChatMessage) => void;
  onReply: (message: SerializedChatMessage) => void;
  onEdit: (messageId: string, body: string) => Promise<boolean>;
  onReact: (messageId: string, emoji: string) => void;
  onStar: (messageId: string, starred: boolean) => void;
  onForward: (message: SerializedChatMessage) => void;
  /** Opens "Message info" (your own messages). */
  onInfo: (message: SerializedChatMessage) => void;
  /** Ticks for your own message (null on other people's). */
  receiptStatus: ReceiptStatus | null;
  onPreview: (file: PreviewFile) => void;
}) {
  const [editing, setEditing] = useState(false);
  const canEdit = !readOnly && checkCanEditMessage({ isAuthor: mine, createdAt: m.createdAt, matterStatus: "OPEN" }).ok;

  if (m.deletedAt) {
    return (
      <li id={`msg-${m.id}`} className={`flex gap-3 ${mine ? "flex-row-reverse" : ""}`}>
        <Avatar name={m.authorName} seed={m.authorId} />
        <div className="max-w-[min(560px,80%)] rounded-card border border-dashed border-border px-3.5 py-2">
          <b className="text-[12px] font-semibold text-text-muted">{mine ? "You" : m.authorName}</b>
          <DeletedMessage message={m} isAdmin={isAdmin} />
        </div>
      </li>
    );
  }

  return (
    <li id={`msg-${m.id}`} className={`group flex gap-3 ${mine ? "flex-row-reverse" : ""}`}>
      <Avatar name={m.authorName} seed={m.authorId} />
      <div className="max-w-[min(560px,80%)]">
        <div
          className={`rounded-card px-3.5 py-2.5 ${mine ? "bg-primary-soft" : "bg-surface-muted"} ${
            m.isPinned ? "ring-1 ring-primary/30" : ""
          }`}
        >
          <div className="mb-1 flex flex-wrap items-baseline gap-2">
            <b className="text-[13px] font-semibold">{mine ? "You" : m.authorName}</b>
            <time className="text-[11px] text-text-muted">
              {formatDate(new Date(m.createdAt), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
            </time>
            {m.editedAt && <span className="text-[11px] text-text-muted">(edited)</span>}
            {receiptStatus && <MessageTicks status={receiptStatus} />}
            {m.isPinned && <Pin className="size-3 text-primary" />}
            {m.starred && <Star className="size-3 fill-current text-warning" aria-label="Starred" />}
          </div>
          {m.forwardedFrom && <ForwardedLabel from={m.forwardedFrom} />}
          {m.replyTo && <ReplyQuote replyTo={m.replyTo} className="bg-surface/70 hover:bg-surface" />}
          {editing ? (
            <InlineEditor
              initialText={mentionsToHandles(m.body)}
              onSave={(text) => onEdit(m.id, serializeMentions(text, m.mentions.map((x) => ({ id: x.userId, name: x.userName }))))}
              onDone={() => setEditing(false)}
            />
          ) : (
            m.body && (
              <p className="m-0 text-[13.5px] whitespace-pre-wrap">
                <MentionText text={m.body} />
              </p>
            )
          )}
          {m.attachments.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {m.attachments.map((att) => (
                <AttachmentChip key={att.id} att={att} variant="tab" onPreview={onPreview} />
              ))}
            </div>
          )}
        </div>
        <ReactionChips reactions={m.reactions} currentUserId={currentUserId} onToggle={(emoji) => onReact(m.id, emoji)} className={mine ? "justify-end" : undefined} />
        {/* Message actions — visible on hover */}
        {!editing && (
          <MessageToolbar
            message={m}
            variant="tab"
            readOnly={readOnly}
            canEdit={canEdit}
            canPin={canPin}
            canForward={canForward}
            onReact={(emoji) => onReact(m.id, emoji)}
            onReply={() => onReply(m)}
            onEdit={() => setEditing(true)}
            onPin={() => onPin(m.id, !m.isPinned)}
            onStar={() => onStar(m.id, !m.starred)}
            onForward={() => onForward(m)}
            onDelete={() => onDelete(m)}
            onInfo={receiptStatus ? () => onInfo(m) : undefined}
          />
        )}
      </div>
    </li>
  );
}
