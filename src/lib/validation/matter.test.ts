import { describe, expect, it } from "vitest";
import { courtSchema, identificationSchema, toUgx, updateMatterDetailsSchema } from "./matter";
import { updateSourceUrlSchema } from "./case-detail";
import { buildCaseWhere, parseCaseFilters } from "@/app/(app)/cases/filters";

const baseDetails = {
  matterId: "m1",
  title: "Nile Horizon v UCAA",
  categoryId: "c1",
  ucaaRole: "DEFENDANT",
  priority: "HIGH",
  confidentiality: "NORMAL",
  serviceDirection: "CAA_SERVED",
};

describe("money fields", () => {
  it("accepts shillings typed with commas and stores them as whole UGX", () => {
    const parsed = identificationSchema.parse({ title: "Test matter", categoryId: "c", matterTypeId: "t", reportedDate: "2026-11-01", amountClaimed: "250,000,000" });
    expect(parsed.amountClaimed).toBe("250000000");
    expect(toUgx(parsed.amountClaimed)).toBe(BigInt(250_000_000));
  });

  it("rejects decimals, letters and absurd lengths", () => {
    for (const bad of ["12.5", "1e9", "ten", "1234567890123456"]) {
      expect(updateMatterDetailsSchema.safeParse({ ...baseDetails, amountClaimed: bad }).success, bad).toBe(false);
    }
  });

  it("treats empty or missing as no amount", () => {
    expect(toUgx(updateMatterDetailsSchema.parse({ ...baseDetails, amountClaimed: "" }).amountClaimed)).toBeNull();
    expect(toUgx(updateMatterDetailsSchema.parse({ ...baseDetails, amountClaimed: null }).amountClaimed)).toBeNull();
  });
});

describe("links people click", () => {
  it("only allows http(s) links — never javascript:", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,hi", "ftp://x", "eccmis.judiciary.go.ug"]) {
      expect(courtSchema.safeParse({ eccmisUrl: bad }).success, bad).toBe(false);
      expect(updateSourceUrlSchema.safeParse({ matterId: "m", sourceUrl: bad }).success, bad).toBe(false);
    }
    expect(courtSchema.safeParse({ eccmisUrl: "https://ecms.judiciary.go.ug/case/123" }).success).toBe(true);
    expect(updateSourceUrlSchema.safeParse({ matterId: "m", sourceUrl: "" }).success).toBe(true);
  });
});

describe("edit case details", () => {
  it("accepts a form where optional fields came back as null (not rendered)", () => {
    const parsed = updateMatterDetailsSchema.safeParse({ ...baseDetails, description: null, filedAt: null, eccmisUrl: null, forumId: null });
    expect(parsed.success).toBe(true);
  });

  it("requires the basics", () => {
    expect(updateMatterDetailsSchema.safeParse({ ...baseDetails, title: "x" }).success).toBe(false);
    expect(updateMatterDetailsSchema.safeParse({ ...baseDetails, ucaaRole: "BYSTANDER" }).success).toBe(false);
  });
});

describe("case list value filter", () => {
  it("ignores a value filter that isn't a number instead of crashing the page", () => {
    const where = buildCaseWhere(parseCaseFilters({ valueMin: "abc", valueMax: "1,000,000" }), { organizationId: "o" });
    expect(where.amountClaimed).toEqual({ lte: BigInt(1_000_000) });
  });
});
