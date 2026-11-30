import { describe, expect, it } from "vitest";
import { isSingleEmoji, QUICK_REACTIONS } from "./emoji";
import { forwardPolicy } from "./rules";
import { reactorSummary } from "@/components/app/chat/reaction-chips";

describe("isSingleEmoji (what may be stored as a reaction)", () => {
  it("accepts one emoji of every kind: plain, with a variation selector, skin-toned, joined, a flag, a keycap", () => {
    for (const e of ["👍", "❤️", "😂", "👍🏽", "👨‍👩‍👧", "🇺🇬", "1️⃣", "⚖️", "✈️"]) expect(isSingleEmoji(e), e).toBe(true);
  });

  it("accepts every quick reaction", () => {
    for (const e of QUICK_REACTIONS) expect(isSingleEmoji(e), e).toBe(true);
  });

  it("refuses text, numbers, several emoji, whitespace and empty input — a reaction must not be free text", () => {
    for (const bad of ["", "a", "ok", "5", "#", " ", "👍👍", "👍 ", "hi 👍", "<script>", "👍\n", "x".repeat(40)]) {
      expect(isSingleEmoji(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("forwardPolicy (where a message may be forwarded)", () => {
  it("lets a Normal case's messages go anywhere, and the department channel's too", () => {
    expect(forwardPolicy("NORMAL")).toEqual({ canForward: true, toDepartment: true, reason: null });
    expect(forwardPolicy(null)).toEqual({ canForward: true, toDepartment: true, reason: null });
  });

  it("keeps a Confidential case's messages out of the organisation-wide department channel", () => {
    const p = forwardPolicy("CONFIDENTIAL");
    expect(p.canForward).toBe(true);
    expect(p.toDepartment).toBe(false);
    expect(p.reason).toMatch(/other case chats/);
  });

  it("never lets a Highly Confidential case's messages leave it", () => {
    const p = forwardPolicy("HIGHLY_CONFIDENTIAL");
    expect(p.canForward).toBe(false);
    expect(p.toDepartment).toBe(false);
    expect(p.reason).toMatch(/can't be forwarded/);
  });
});

describe("reactorSummary (the tooltip on a reaction)", () => {
  const u = (id: string, name: string) => ({ id, name });
  it("puts you first and joins names naturally", () => {
    expect(reactorSummary([u("a", "Agnes")], "me")).toBe("Agnes");
    expect(reactorSummary([u("a", "Agnes"), u("me", "Me")], "me")).toBe("You and Agnes");
    expect(reactorSummary([u("a", "Agnes"), u("b", "Brian"), u("me", "Me")], "me")).toBe("You, Agnes and Brian");
  });
  it("collapses long lists", () => {
    expect(reactorSummary([u("a", "A"), u("b", "B"), u("c", "C"), u("d", "D")], "me")).toBe("A, B and 2 others");
  });
});
