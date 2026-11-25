import { describe, expect, it } from "vitest";
import { isOverdue, overdueCutoff } from "./time";

// A date-only due date as the app stores it: midnight UTC of that day (= 03:00 in Kampala).
const due = (day: string) => new Date(`${day}T00:00:00.000Z`);

describe("isOverdue — due dates are Kampala calendar days", () => {
  it("is not overdue at any point on the day it's due", () => {
    expect(isOverdue(due("2026-11-25"), new Date("2026-11-25T00:30:00+03:00"))).toBe(false);
    expect(isOverdue(due("2026-11-25"), new Date("2026-11-25T14:00:00+03:00"))).toBe(false);
    expect(isOverdue(due("2026-11-25"), new Date("2026-11-25T23:59:00+03:00"))).toBe(false);
  });
  it("becomes overdue once that day has ended in Kampala", () => {
    expect(isOverdue(due("2026-11-25"), new Date("2026-11-26T00:00:00+03:00"))).toBe(true);
    // 22:30 UTC on the 25th is already the 26th in Kampala.
    expect(isOverdue(due("2026-11-25"), new Date("2026-11-25T22:30:00Z"))).toBe(true);
  });
  it("accepts ISO strings from serialized rows", () => {
    expect(isOverdue("2026-11-24T00:00:00.000Z", new Date("2026-11-25T09:00:00+03:00"))).toBe(true);
  });
  it("gives a cutoff usable as a database `lt` filter", () => {
    expect(overdueCutoff(new Date("2026-11-25T22:30:00Z")).toISOString()).toBe("2026-11-26T00:00:00.000Z");
  });
});
