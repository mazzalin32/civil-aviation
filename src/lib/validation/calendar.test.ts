import { describe, expect, it } from "vitest";
import { personalEntrySchema } from "./calendar";

describe("personalEntrySchema", () => {
  // A Lawyer's form has no "For" picker (Admin-only), so FormData.get("forUserId") is null.
  // That used to fail the whole form with "Invalid input" — Lawyers couldn't add entries at all.
  it("accepts fields the form didn't render (FormData gives null)", () => {
    const parsed = personalEntrySchema.safeParse({ title: "Annual leave", startsAt: "2026-11-25T10:00", endsAt: "", matterId: "", forUserId: null });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.forUserId).toBeUndefined();
  });
  it("still requires a title", () => {
    expect(personalEntrySchema.safeParse({ title: " ", startsAt: "2026-11-25T10:00", forUserId: null }).success).toBe(false);
  });
});
