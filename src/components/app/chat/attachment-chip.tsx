"use client";

import { Download, FileText, Link2, Mic } from "lucide-react";
import type { SerializedChatAttachment } from "@/app/(app)/cases/[id]/tabs/discussion-actions";
import type { PreviewFile } from "@/components/app/file-preview-modal";
import { formatFileSize } from "./chat-utils";
import { VoiceNotePlayer } from "./voice-note-player";

/** The preview-modal payload for a chat attachment (served by the permission-checked download route). */
export function previewFileFor(att: SerializedChatAttachment): PreviewFile {
  return {
    name: att.name,
    size: att.size,
    mimeType: att.mimeType,
    viewUrl: `${att.downloadUrl}?action=view`,
    downloadUrl: `${att.downloadUrl}?action=download`,
  };
}

/** A clickable attachment on a message: opens the preview; the arrow downloads. */
export function AttachmentChip({
  att,
  variant,
  onPreview,
}: {
  att: SerializedChatAttachment;
  variant: "hub" | "tab";
  onPreview: (file: PreviewFile) => void;
}) {
  const hub = variant === "hub";
  // A recorded voice note plays inline with its waveform instead of opening the preview.
  if (att.mimeType.startsWith("audio/") && !att.isLinkedDocument) {
    return (
      <VoiceNotePlayer
        id={att.id}
        viewUrl={`${att.downloadUrl}?action=view`}
        downloadUrl={`${att.downloadUrl}?action=download`}
        variant={variant}
      />
    );
  }
  const icon = att.isLinkedDocument ? (
    <Link2 className={hub ? "size-3.5 shrink-0 text-primary" : "size-3.5 text-primary"} />
  ) : att.mimeType.startsWith("audio/") ? (
    <Mic className={hub ? "size-3.5 shrink-0 text-text-muted" : "size-3.5 text-text-muted"} />
  ) : (
    <FileText className={hub ? "size-3.5 shrink-0 text-text-muted" : "size-3.5 text-text-muted"} />
  );

  return (
    <div
      onClick={() => onPreview(previewFileFor(att))}
      className={
        hub
          ? "group/att inline-flex cursor-pointer items-center gap-2 rounded-md border border-border/70 bg-surface px-2.5 py-1 text-xs text-text shadow-2xs transition-colors select-none hover:bg-surface-muted"
          : "group/att mt-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-border px-2.5 py-1 text-[12px] text-text shadow-2xs transition-colors hover:bg-surface-muted"
      }
      title={`Preview ${att.name}`}
    >
      {icon}
      <span
        className={
          hub
            ? "max-w-[200px] truncate font-medium transition-colors group-hover/att:text-primary"
            : "max-w-[180px] truncate transition-colors group-hover/att:text-primary"
        }
      >
        {att.name}
      </span>
      {hub && att.isLinkedDocument && (
        <span className="rounded bg-primary-soft px-1 text-[9px] font-semibold text-primary">Case Doc</span>
      )}
      <span className={hub ? "text-[10px] text-text-muted" : "text-text-muted"}>{formatFileSize(att.size)}</span>
      <a
        href={`${att.downloadUrl}?action=download`}
        download
        onClick={(e) => e.stopPropagation()}
        className={
          hub
            ? "ml-0.5 rounded p-0.5 text-text-muted transition-colors hover:bg-surface-muted/80 hover:text-text"
            : "ml-0.5 rounded p-0.5 text-text-muted transition-colors hover:bg-surface-muted hover:text-text"
        }
        title="Download file"
      >
        <Download className={hub ? "size-3 shrink-0" : "size-3"} />
      </a>
    </div>
  );
}
