import { describe, expect, it } from "vitest";
import {
  postCaseMessageSchema,
  togglePinMessageSchema,
  deleteCaseMessageSchema,
  MAX_CHAT_ATTACHMENT_BYTES,
} from "@/lib/validation/case-chat";

describe("Case Chat Validation Schemas", () => {
  describe("postCaseMessageSchema", () => {
    it("validates valid message inputs", () => {
      const parsed = postCaseMessageSchema.parse({
        matterId: "matter-123",
        body: "Hello team, here is the update.",
        attachedDocumentIds: ["doc-1"],
      });
      expect(parsed.matterId).toBe("matter-123");
      expect(parsed.body).toBe("Hello team, here is the update.");
      expect(parsed.attachedDocumentIds).toEqual(["doc-1"]);
    });

    it("applies default empty arrays and empty body", () => {
      const parsed = postCaseMessageSchema.parse({
        matterId: "matter-456",
      });
      expect(parsed.body).toBe("");
      expect(parsed.attachedDocumentIds).toEqual([]);
    });

    it("fails when matterId is empty", () => {
      const result = postCaseMessageSchema.safeParse({
        matterId: "",
        body: "Test",
      });
      expect(result.success).toBe(false);
    });

    it("fails when message body exceeds 4000 characters", () => {
      const longBody = "a".repeat(4001);
      const result = postCaseMessageSchema.safeParse({
        matterId: "matter-123",
        body: longBody,
      });
      expect(result.success).toBe(false);
    });

    it("defines 25MB attachment limit", () => {
      expect(MAX_CHAT_ATTACHMENT_BYTES).toBe(25 * 1024 * 1024);
    });
  });

  describe("togglePinMessageSchema", () => {
    it("validates pin/unpin inputs", () => {
      const parsed = togglePinMessageSchema.parse({
        matterId: "matter-123",
        messageId: "msg-1",
        isPinned: true,
      });
      expect(parsed.isPinned).toBe(true);
    });

    it("rejects non-boolean isPinned", () => {
      const result = togglePinMessageSchema.safeParse({
        matterId: "matter-123",
        messageId: "msg-1",
        isPinned: "true",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("deleteCaseMessageSchema", () => {
    it("validates delete inputs", () => {
      const parsed = deleteCaseMessageSchema.parse({
        matterId: "matter-123",
        messageId: "msg-1",
      });
      expect(parsed.matterId).toBe("matter-123");
      expect(parsed.messageId).toBe("msg-1");
    });
  });
});
