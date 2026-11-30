"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, Search, Star, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AttachDocumentDialog, type LinkableDocument } from "@/components/app/chat/attach-document-dialog";
import { flashMessage, matchesThreadSearch, toMentionUsers } from "@/components/app/chat/chat-utils";
import { StarredDrawer } from "@/components/app/chat/starred-drawer";
import { TypingIndicator } from "@/components/app/chat/typing-indicator";
import { ThreadDialogs } from "@/components/app/chat/thread-dialogs";
import { forwardPolicy, type MatterConfidentiality } from "@/lib/chat/rules";
import { ThreadSearchBar } from "@/components/app/chat/thread-search-bar";
import { LoadEarlierButton, NewMessagesDivider, ReadOnlyNotice } from "@/components/app/chat/thread-notices";
import { useChatThread } from "@/components/app/chat/use-chat-thread";
import { caseThreadApi } from "@/components/app/chat/thread-api";
import { useMessageComposer } from "@/components/app/chat/use-message-composer";
import { FilePreviewModal, type PreviewFile } from "@/components/app/file-preview-modal";
import { VideoCallPanel } from "@/components/app/video-call-panel";
import type { SerializedChatMessage } from "./discussion-actions";
import { PinnedBanner } from "./pinned-banner";
import { TabComposer } from "./tab-composer";
import { TabMessageBubble } from "./tab-message-bubble";

export type { SerializedChatMessage };

/** The case page's Discussion tab: this matter's thread, assigned counsel and Admins only (spec §5.7). */
export function DiscussionTab({
  matterId,
  currentUserId,
  messages: initialMessages,
  team,
  mentionable,
  caseDocuments,
  canPin,
  confidentiality,
  readOnly,
  isAdmin,
  hasMoreEarlier,
  cursor,
  lastReadAt,
}: {
  matterId: string;
  currentUserId: string;
  messages: SerializedChatMessage[];
  team: { id: string; name: string; role: string }[];
  /** Who can be @mentioned: the people who can open this chat. */
  mentionable: { id: string; name: string }[];
  caseDocuments: LinkableDocument[];
  canPin: boolean;
  /** The case's confidentiality — decides where its messages may be forwarded. */
  confidentiality: MatterConfidentiality;
  /** Closed matter: no posting, pinning or deleting. */
  readOnly: boolean;
  isAdmin: boolean;
  hasMoreEarlier: boolean;
  cursor: string | null;
  /** How far you had read this thread before opening it (ISO). */
  lastReadAt: string;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const api = useMemo(() => caseThreadApi(matterId), [matterId]);
  const thread = useChatThread({ api, currentUserId, lastReadAt, endRef, initial: { messages: initialMessages, hasMoreEarlier, cursor } });
  const composer = useMessageComposer({
    api,
    mentionUsers: toMentionUsers(mentionable, team),
    caseDocuments,
    onPosted: thread.addMessage,
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [showStarred, setShowStarred] = useState(false);
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  const [callOpen, setCallOpen] = useState(false);

  const active = thread.messages.filter((m) => !m.deletedAt);
  const matches = active.filter((m) => matchesThreadSearch(m, searchQuery));
  const starred = active.filter((m) => m.starred);
  // Deleted messages stay as "This message was deleted" placeholders, except while searching.
  const visibleMessages = searchQuery ? matches : thread.messages;
  const canForward = forwardPolicy(confidentiality).canForward;

  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => setShowSearch((v) => !v)}>
          <Search className="size-4" />
          {showSearch ? "Close search" : "Search messages"}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setShowStarred((v) => !v)}>
          <Star className={`size-4 ${starred.length > 0 ? "fill-current text-warning" : ""}`} />
          Starred{starred.length > 0 ? ` (${starred.length})` : ""}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setCallOpen(true)}>
          <Video className="size-4" />
          Start video call
        </Button>
        <Link
          href={`/chat?caseId=${matterId}`}
          className="ml-auto inline-flex items-center gap-1.5 rounded-control border border-border px-3 py-1.5 text-xs font-medium text-text hover:bg-surface-muted"
        >
          <ExternalLink className="size-3.5 text-text-muted" />
          <span>Open in Case Chat Hub</span>
        </Link>
      </div>
      {showSearch && (
        <ThreadSearchBar
          variant="tab"
          query={searchQuery}
          onQueryChange={setSearchQuery}
          matchCount={searchQuery ? matches.length : 0}
          onClose={() => {
            setSearchQuery("");
            setShowSearch(false);
          }}
        />
      )}

      {showStarred && (
        <StarredDrawer starred={starred} onUnstar={(id) => thread.toggleStar(id, false)} onJump={(id) => flashMessage(id)} onClose={() => setShowStarred(false)} />
      )}

      <PinnedBanner messages={thread.messages} onUnpin={(id) => thread.togglePin(id, false)} canPin={canPin && !readOnly} />

      <div className="grid gap-3 rounded-card border border-border bg-surface p-5 shadow-card">
        {visibleMessages.length === 0 ? (
          <p className="m-0 text-[13px] text-text-muted">
            {searchQuery ? "No messages match your search." : "No messages yet — start the thread for this case."}
          </p>
        ) : (
          <ul className="m-0 grid list-none gap-4 p-0">
            {thread.hasMore && (
              <li className="flex justify-center">
                <LoadEarlierButton loading={thread.loadingEarlier} onClick={() => thread.loadEarlier(null)} />
              </li>
            )}
            {visibleMessages.map((m) => (
              <Fragment key={m.id}>
                {m.id === thread.firstUnreadId && (
                  <li>
                    <NewMessagesDivider />
                  </li>
                )}
                <TabMessageBubble
                  message={m}
                  currentUserId={currentUserId}
                  mine={m.authorId === currentUserId}
                  canPin={canPin}
                  canForward={canForward}
                  readOnly={readOnly}
                  isAdmin={isAdmin}
                  onPin={thread.togglePin}
                  onDelete={thread.setDeleteTarget}
                  onReply={composer.startReply}
                  onEdit={thread.editMessage}
                  onReact={thread.toggleReaction}
                  onStar={thread.toggleStar}
                  onForward={thread.setForwardTarget}
                  onInfo={thread.setInfoTarget}
                  receiptStatus={m.authorId === currentUserId ? thread.statusFor(m) : null}
                  onPreview={setPreviewFile}
                />
              </Fragment>
            ))}
          </ul>
        )}
        <div ref={endRef} />
      </div>

      {readOnly ? (
        <ReadOnlyNotice className="rounded-card border border-border p-4 text-[13px]" />
      ) : (
        <div className="grid gap-1">
          <TypingIndicator names={thread.typingNames} />
          <TabComposer composer={composer} />
        </div>
      )}

      {composer.showAttachDialog && (
        <AttachDocumentDialog
          documents={caseDocuments}
          alreadyLinked={composer.linkedDocIds}
          onLink={composer.linkDocuments}
          onClose={() => composer.setShowAttachDialog(false)}
        />
      )}

      <ThreadDialogs thread={thread} api={api} currentUserId={currentUserId} isAdmin={isAdmin} readOnly={readOnly} />
      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
      <VideoCallPanel matterId={matterId} open={callOpen} onClose={() => setCallOpen(false)} />
    </div>
  );
}
