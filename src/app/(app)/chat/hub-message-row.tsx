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
import { cn } from "@/lib/utils";
import type { SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";

/** One message in the Chat hub: avatar, author, time, body, attachments, reactions and a hover toolbar. */
export function HubMessageRow({
  message: m,
  currentUserId,
  isMine,
  assignmentRole,
  highlighted,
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
  isMine: boolean;
  /** LEAD / SUPPORT badge next to the author, when they're on the case team. */
  assignmentRole: string | null;
  highlighted: boolean;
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
  const canEdit = !readOnly && checkCanEditMessage({ isAuthor: isMine, createdAt: m.createdAt, matterStatus: "OPEN" }).ok;

  if (m.deletedAt) {
    return (
      <div id={`msg-${m.id}`} className="flex items-start gap-3 rounded-lg p-2">
        <Avatar name={m.authorName} seed={m.authorId} className="mt-0.5 size-8 shrink-0 rounded-full text-xs opacity-60" />
        <div className="min-w-0 flex-1">
          <span className="text-[13px] font-semibold text-text-muted">{m.authorName}</span>
          <DeletedMessage message={m} isAdmin={isAdmin} />
        </div>
      </div>
    );
  }

  return (
    <div
      id={`msg-${m.id}`}
      className={cn(
        "group relative flex items-start gap-3 rounded-lg p-2 transition-colors duration-700 hover:bg-surface-muted/30",
        highlighted && "bg-primary-soft ring-1 ring-primary/40",
      )}
    >
      <Avatar name={m.authorName} seed={m.authorId} className="size-8 text-xs shrink-0 mt-0.5 rounded-full" />

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-text">
            {m.authorName}
            {isMine && <span className="ml-1 text-[11px] font-normal text-text-muted">(You)</span>}
          </span>
          {assignmentRole && (
            <span className="rounded bg-surface-muted px-1.5 py-0.2 text-[9px] uppercase font-bold text-text-muted tracking-wider border border-border/40">
              {assignmentRole}
            </span>
          )}
          <time className="text-[10px] text-text-muted">{formatDate(new Date(m.createdAt), { hour: "numeric", minute: "2-digit" })}</time>
          {receiptStatus && <MessageTicks status={receiptStatus} />}
          {m.editedAt && (
            <span className="text-[10px] text-text-muted" title={`Edited ${formatDate(new Date(m.editedAt), { hour: "numeric", minute: "2-digit" })}`}>
              (edited)
            </span>
          )}
          {m.isPinned && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-primary">
              <Pin className="size-2.5" /> Pinned
            </span>
          )}
          {m.starred && <Star className="size-3 fill-current text-warning" aria-label="Starred" />}
        </div>

        {m.forwardedFrom && <ForwardedLabel from={m.forwardedFrom} />}
        {m.replyTo && <ReplyQuote replyTo={m.replyTo} />}

        {editing ? (
          <InlineEditor
            initialText={mentionsToHandles(m.body)}
            onSave={(text) => onEdit(m.id, serializeMentions(text, m.mentions.map((x) => ({ id: x.userId, name: x.userName }))))}
            onDone={() => setEditing(false)}
          />
        ) : (
          m.body && (
            <p className="m-0 text-[13.5px] leading-relaxed text-text whitespace-pre-wrap">
              <MentionText text={m.body} variant="chip" />
            </p>
          )
        )}

        {m.attachments.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-2">
            {m.attachments.map((att) => (
              <AttachmentChip key={att.id} att={att} variant="hub" onPreview={onPreview} />
            ))}
          </div>
        )}

        <ReactionChips reactions={m.reactions} currentUserId={currentUserId} onToggle={(emoji) => onReact(m.id, emoji)} />
      </div>

      {!editing && (
        <MessageToolbar
          message={m}
          variant="hub"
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
  );
}
