"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { canAccessMatterChat, requireMatterChatAccess, requireRole, visibleMattersWhere } from "@/lib/authz";
import type { CurrentUser } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { isSingleEmoji } from "@/lib/chat/emoji";
import { forwardPolicy } from "@/lib/chat/rules";
import { getMentionableUsers, groupReactions } from "@/lib/chat/messages";
import { notifyThreadActivity } from "@/lib/chat/notify-message";
import { notifyDepartmentActivity } from "@/lib/chat/notify-department";
import { caseThreadKey, departmentThreadKey, markTyping } from "@/lib/chat/presence";
import { forwardSchema, forwardTargetsSchema, hideSchema, reactionSchema, starSchema, typingSchema, type ThreadRef } from "@/lib/validation/chat-actions";
import type { ActionResult, SerializedChatMessage } from "@/app/(app)/cases/[id]/tabs/discussion-actions";

/** One person may put at most this many different reactions on one message. */
const MAX_REACTIONS_PER_PERSON = 5;

type Matter = { id: string; title: string; reference: string; status: string; confidentiality: "NORMAL" | "CONFIDENTIAL" | "HIGHLY_CONFIDENTIAL"; organizationId: string };
type Ctx = { user: CurrentUser; kind: "case"; matter: Matter } | { user: CurrentUser; kind: "department"; organizationId: string };

/** The same access rules as reading and posting in that conversation — nobody reacts to, stars or forwards from a chat they can't open. */
async function authorize(ref: ThreadRef): Promise<Ctx> {
  if (ref.kind === "case") {
    const user = await requireMatterChatAccess(ref.matterId);
    const matter = await db.matter.findUnique({
      where: { id: ref.matterId },
      select: { id: true, title: true, reference: true, status: true, confidentiality: true, organizationId: true },
    });
    if (!matter) redirect("/forbidden");
    return { user, kind: "case", matter };
  }
  const user = await requireRole("ADMIN", "LAWYER");
  if (!user.organizationId) redirect("/forbidden");
  return { user, kind: "department", organizationId: user.organizationId };
}

type Found = {
  id: string;
  authorId: string;
  body: string;
  deletedAt: Date | null;
  attachments: { name: string; size: number; mimeType: string; storageKey: string | null; sha256: string | null; encryptedDataKey: string | null; iv: string | null; authTag: string | null; scanStatus: "PENDING" | "CLEAN" | "INFECTED" | "ERROR"; scanDetail: string | null; documentId: string | null }[];
};

async function findMessage(ctx: Ctx, messageId: string): Promise<Found | null> {
  if (ctx.kind === "case") {
    return db.matterMessage.findFirst({ where: { id: messageId, matterId: ctx.matter.id }, include: { attachments: true } });
  }
  const m = await db.groupMessage.findFirst({ where: { id: messageId, organizationId: ctx.organizationId } });
  return m ? { ...m, attachments: [] } : null;
}

/** Which of the two message tables a row of reactions / marks belongs to. */
const ownerKey = (ctx: Ctx, messageId: string) => (ctx.kind === "case" ? { matterMessageId: messageId } : { groupMessageId: messageId });

/** Bumps the message's `updatedAt` so everyone's live-sync poll picks the change up (see lib/chat/sync.ts). */
function touch(tx: Prisma.TransactionClient, ctx: Ctx, messageId: string) {
  return ctx.kind === "case"
    ? tx.matterMessage.update({ where: { id: messageId }, data: { updatedAt: new Date() } })
    : tx.groupMessage.update({ where: { id: messageId }, data: { updatedAt: new Date() } });
}

const isUniqueViolation = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";

/** Adds your reaction, or takes it back if you already gave that emoji. Returns the message's reactions as they now stand. */
export async function toggleReaction(raw: unknown): Promise<ActionResult<{ reactions: SerializedChatMessage["reactions"] }>> {
  const parsed = reactionSchema.safeParse(raw);
  if (!parsed.success) return { error: "Invalid request." };
  const { thread, messageId, emoji } = parsed.data;
  if (!isSingleEmoji(emoji)) return { error: "Choose a single emoji." };

  const ctx = await authorize(thread);
  const message = await findMessage(ctx, messageId);
  if (!message || message.deletedAt) return { error: "Message not found." };

  const mine = { userId: ctx.user.id, emoji, ...ownerKey(ctx, message.id) };
  const existing = await db.messageReaction.findFirst({ where: mine });
  if (!existing) {
    const given = await db.messageReaction.count({ where: { userId: ctx.user.id, ...ownerKey(ctx, message.id) } });
    if (given >= MAX_REACTIONS_PER_PERSON) return { error: `You can add up to ${MAX_REACTIONS_PER_PERSON} different reactions to a message.` };
  }

  try {
    await db.$transaction(async (tx) => {
      if (existing) await tx.messageReaction.delete({ where: { id: existing.id } });
      else await tx.messageReaction.create({ data: mine });
      await touch(tx, ctx, message.id);
      await writeAudit(
        {
          userId: ctx.user.id,
          action: existing ? "message.unreact" : "message.react",
          entity: ctx.kind === "case" ? "MatterMessage" : "GroupMessage",
          entityId: message.id,
          after: { emoji },
        },
        tx,
      );
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e; // a double-click raced itself: the reaction is already there
  }

  const rows = await db.messageReaction.findMany({
    where: ownerKey(ctx, message.id),
    include: { user: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return { data: { reactions: groupReactions(rows) } };
}

/** Finds this person's private marks on a message. */
function findState(ctx: Ctx, messageId: string) {
  return db.messageUserState.findFirst({ where: { userId: ctx.user.id, ...ownerKey(ctx, messageId) } });
}

/** Stars or un-stars a message for you only. Per-person view state, so not audited (like marking a thread read). */
export async function setStarred(raw: unknown): Promise<ActionResult<{ starred: boolean }>> {
  const parsed = starSchema.safeParse(raw);
  if (!parsed.success) return { error: "Invalid request." };
  const { thread, messageId, starred } = parsed.data;

  const ctx = await authorize(thread);
  const message = await findMessage(ctx, messageId);
  if (!message || message.deletedAt) return { error: "Message not found." };

  const state = await findState(ctx, message.id);
  if (state) {
    if (!starred && !state.hidden) await db.messageUserState.delete({ where: { id: state.id } });
    else await db.messageUserState.update({ where: { id: state.id }, data: { starred } });
  } else if (starred) {
    await db.messageUserState.create({ data: { userId: ctx.user.id, starred: true, ...ownerKey(ctx, message.id) } });
  }
  return { data: { starred } };
}

/** "Delete for me": the message disappears from your view only; everyone else still sees it. Not audited (it changes nothing shared). */
export async function hideMessageForMe(raw: unknown): Promise<ActionResult> {
  const parsed = hideSchema.safeParse(raw);
  if (!parsed.success) return { error: "Invalid request." };
  const { thread, messageId } = parsed.data;

  const ctx = await authorize(thread);
  const message = await findMessage(ctx, messageId);
  if (!message) return { error: "Message not found." };

  const state = await findState(ctx, message.id);
  if (state) await db.messageUserState.update({ where: { id: state.id }, data: { hidden: true } });
  else await db.messageUserState.create({ data: { userId: ctx.user.id, hidden: true, ...ownerKey(ctx, message.id) } });
  return {};
}

/** "…is typing": the browser calls this (throttled) while you type; others see it for a few seconds on their next poll. Not audited — transient. */
export async function setTyping(raw: unknown): Promise<ActionResult> {
  const parsed = typingSchema.safeParse(raw);
  if (!parsed.success) return { error: "Invalid request." };
  const ctx = await authorize(parsed.data.thread);
  await markTyping(ctx.user.id, ctx.kind === "case" ? caseThreadKey(ctx.matter.id) : departmentThreadKey(ctx.organizationId));
  return {};
}

export type ForwardTargets = {
  cases: { id: string; reference: string; title: string }[];
  /** The department channel is a valid destination. */
  department: boolean;
  /** Why some destinations are missing (e.g. a confidential case's messages can't go to the whole department). */
  note: string | null;
};

/** The conversations this person may forward a message from `thread` into. */
export async function getForwardTargets(raw: unknown): Promise<ActionResult<ForwardTargets>> {
  const parsed = forwardTargetsSchema.safeParse(raw);
  if (!parsed.success) return { error: "Invalid request." };
  const ctx = await authorize(parsed.data.thread);

  const policy = forwardPolicy(ctx.kind === "case" ? ctx.matter.confidentiality : null);
  if (!policy.canForward) return { error: policy.reason ?? "This message can't be forwarded." };

  const isAdmin = ctx.user.role === "ADMIN";
  const cases = await db.matter.findMany({
    where: {
      AND: [
        visibleMattersWhere(ctx.user),
        { status: { not: "CLOSED" } },
        ctx.kind === "case" ? { id: { not: ctx.matter.id } } : {},
        isAdmin ? {} : { assignments: { some: { userId: ctx.user.id, removedAt: null } } }, // you can only post where you are on the case
      ],
    },
    select: { id: true, reference: true, title: true },
    orderBy: { lastActivityAt: "desc" },
    take: 100,
  });

  return {
    data: {
      cases,
      department: policy.toDepartment && ctx.kind === "case" && Boolean(ctx.user.organizationId),
      note: policy.reason,
    },
  };
}

export type ForwardResult = { label: string; ok: boolean; error?: string };

/**
 * Forwards a message into up to five other conversations, as a new message from you labelled "Forwarded from …".
 * Case-to-case keeps the message's uploaded files (the same encrypted bytes, re-listed on the new message); linked
 * case documents and the department channel don't carry files. Each destination is checked on its own, so one
 * refusal doesn't stop the others. Audited per destination.
 */
export async function forwardMessage(raw: unknown): Promise<ActionResult<{ results: ForwardResult[] }>> {
  const parsed = forwardSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request." };
  const { source, messageId, destinations } = parsed.data;

  const ctx = await authorize(source);
  const message = await findMessage(ctx, messageId);
  if (!message || message.deletedAt) return { error: "Message not found." };

  const policy = forwardPolicy(ctx.kind === "case" ? ctx.matter.confidentiality : null);
  if (!policy.canForward) return { error: policy.reason ?? "This message can't be forwarded." };

  const label = ctx.kind === "case" ? ctx.matter.reference : "Department chat";
  const files = message.attachments.filter((a) => !a.documentId && a.storageKey && a.encryptedDataKey && a.iv && a.authTag);
  const user = ctx.user;

  const seen = new Set<string>();
  const results: ForwardResult[] = [];
  for (const dest of destinations) {
    const key = dest.kind === "case" ? `case:${dest.matterId}` : "department";
    if (seen.has(key)) continue;
    seen.add(key);
    if (ctx.kind === "case" && dest.kind === "case" && dest.matterId === ctx.matter.id) continue; // not into the chat it came from
    if (ctx.kind === "department" && dest.kind === "department") continue;

    if (dest.kind === "case") {
      const target = await db.matter.findFirst({
        where: { AND: [{ id: dest.matterId }, visibleMattersWhere(user)] },
        select: { id: true, title: true, reference: true, status: true, confidentiality: true, organizationId: true },
      });
      if (!target) {
        results.push({ label: "A case", ok: false, error: "That case no longer exists." });
        continue;
      }
      if (target.status === "CLOSED") {
        results.push({ label: target.reference, ok: false, error: "That case is closed." });
        continue;
      }
      if (!(await canAccessMatterChat(user.id, user.role, target.id))) {
        results.push({ label: target.reference, ok: false, error: "You're not on that case." });
        continue;
      }

      const created = await db.$transaction(async (tx) => {
        const m = await tx.matterMessage.create({ data: { matterId: target.id, authorId: user.id, body: message.body, forwardedFrom: label } });
        for (const a of files) {
          await tx.matterMessageAttachment.create({
            data: {
              messageId: m.id,
              name: a.name,
              size: a.size,
              mimeType: a.mimeType,
              storageKey: a.storageKey,
              sha256: a.sha256,
              encryptedDataKey: a.encryptedDataKey,
              iv: a.iv,
              authTag: a.authTag,
              scanStatus: a.scanStatus,
              scanDetail: a.scanDetail,
            },
          });
        }
        await tx.matter.update({ where: { id: target.id }, data: { lastActivityAt: new Date() } });
        await writeAudit(
          { userId: user.id, action: "message.forward", entity: "MatterMessage", entityId: m.id, after: { from: label, sourceMessageId: message.id, files: files.length } },
          tx,
        );
        return m;
      });

      const mentionable = await getMentionableUsers(target.id, target.organizationId);
      await notifyThreadActivity({
        matter: target,
        author: { id: user.id, name: user.name },
        message: { id: created.id, body: message.body },
        mentionedIds: [], // forwarding is not a fresh @mention
        replyToAuthorId: null,
        participantIds: mentionable.map((u) => u.id),
      });
      results.push({ label: target.reference, ok: true });
      continue;
    }

    // Destination: the department channel.
    if (!policy.toDepartment) {
      results.push({ label: "Department chat", ok: false, error: policy.reason ?? "Not allowed from this case." });
      continue;
    }
    if (!user.organizationId || (user.role !== "ADMIN" && user.role !== "LAWYER")) {
      results.push({ label: "Department chat", ok: false, error: "You're not in the department chat." });
      continue;
    }
    if (!message.body.trim()) {
      results.push({ label: "Department chat", ok: false, error: "This message is only attachments, which the department chat can't hold." });
      continue;
    }
    const created = await db.groupMessage.create({ data: { organizationId: user.organizationId, authorId: user.id, body: message.body, forwardedFrom: label } });
    await writeAudit({ userId: user.id, action: "message.forward", entity: "GroupMessage", entityId: created.id, after: { from: label, sourceMessageId: message.id } });
    await notifyDepartmentActivity({ author: { id: user.id, name: user.name }, message: { id: created.id, body: message.body }, mentionedIds: [], replyToAuthorId: null });
    results.push({ label: "Department chat", ok: true });
  }

  revalidatePath("/chat");
  return { data: { results } };
}
