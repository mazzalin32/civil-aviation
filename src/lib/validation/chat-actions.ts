import { z } from "zod";
import { MAX_FORWARD_DESTINATIONS } from "../chat/rules";

/** Which conversation an action is about: one case's discussion, or the organisation's department channel. */
export const threadRefSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("case"), matterId: z.string().min(1) }),
  z.object({ kind: z.literal("department") }),
]);
export type ThreadRef = z.infer<typeof threadRefSchema>;

export const reactionSchema = z.object({
  thread: threadRefSchema,
  messageId: z.string().min(1),
  emoji: z.string().min(1).max(32),
});

export const starSchema = z.object({ thread: threadRefSchema, messageId: z.string().min(1), starred: z.boolean() });

export const hideSchema = z.object({ thread: threadRefSchema, messageId: z.string().min(1) });

export const forwardTargetsSchema = z.object({ thread: threadRefSchema });

export const typingSchema = z.object({ thread: threadRefSchema });

export const forwardSchema = z.object({
  source: threadRefSchema,
  messageId: z.string().min(1),
  destinations: z.array(threadRefSchema).min(1, "Choose where to forward it").max(MAX_FORWARD_DESTINATIONS, `You can forward to at most ${MAX_FORWARD_DESTINATIONS} chats at once`),
});
