import { describe, expect, it } from "vitest";
import { receiptStatus, recipientState, typingLabel, type Receipt } from "./receipts";

const sentAt = "2026-11-30T10:00:00.000Z";
const before = "2026-11-30T09:59:00.000Z";
const after = "2026-11-30T10:05:00.000Z";
const r = (name: string, deliveredAt: string | null, readAt: string | null): Receipt => ({ userId: name, name, deliveredAt, readAt });

describe("recipientState", () => {
  it("is pending until their screen has received the message", () => {
    expect(recipientState(sentAt, { deliveredAt: null, readAt: null })).toBe("pending");
    expect(recipientState(sentAt, { deliveredAt: before, readAt: before })).toBe("pending"); // only received older messages
  });
  it("is delivered once received, read once they have read up to or past it", () => {
    expect(recipientState(sentAt, { deliveredAt: after, readAt: null })).toBe("delivered");
    expect(recipientState(sentAt, { deliveredAt: after, readAt: after })).toBe("read");
  });
  it("counts a read as a delivery even if no delivery was ever stamped (messages read before ticks existed)", () => {
    expect(recipientState(sentAt, { deliveredAt: null, readAt: after })).toBe("read");
  });
});

describe("receiptStatus (the ticks on your own message)", () => {
  it("stays 'sent' with nobody else in the chat", () => {
    expect(receiptStatus(sentAt, [])).toBe("sent");
  });
  it("is 'delivered' only when everyone has received it, 'read' only when everyone has read it", () => {
    expect(receiptStatus(sentAt, [r("a", after, null), r("b", null, null)])).toBe("sent");
    expect(receiptStatus(sentAt, [r("a", after, null), r("b", after, null)])).toBe("delivered");
    expect(receiptStatus(sentAt, [r("a", after, after), r("b", after, null)])).toBe("delivered");
    expect(receiptStatus(sentAt, [r("a", after, after), r("b", after, after)])).toBe("read");
  });
  it("an older message can be read while a newer one is still only delivered", () => {
    const readers = [r("a", after, "2026-11-30T10:02:00.000Z")];
    expect(receiptStatus("2026-11-30T10:01:00.000Z", readers)).toBe("read");
    expect(receiptStatus("2026-11-30T10:03:00.000Z", readers)).toBe("delivered");
  });
});

describe("typingLabel", () => {
  it("reads naturally for one, two and many", () => {
    expect(typingLabel([])).toBeNull();
    expect(typingLabel(["Agnes"])).toBe("Agnes is typing…");
    expect(typingLabel(["Agnes", "Brian"])).toBe("Agnes and Brian are typing…");
    expect(typingLabel(["A", "B", "C"])).toBe("3 people are typing…");
  });
});
