import { describe, expect, it } from "vitest";
import { carrySource, openingCash } from "./carry";

describe("openingCash", () => {
  it("is checking minus card debt on the month's first day", () => {
    expect(openingCash({ cash: 72553, cardDebt: 207399, movedSince: 0 })).toBe(-134846);
  });

  it("undoes what moved since the month started", () => {
    // Salary in (+3.737,86) and a card purchase (−50,00) since day 1.
    expect(openingCash({ cash: 72553 + 373786, cardDebt: 207399 + 5000, movedSince: 373786 - 5000 })).toBe(-134846);
  });
});

describe("carrySource", () => {
  it.each([
    ["2026-11", "actual"],
    ["2026-12", "actual"],
    ["2027-01", "projected"],
    ["2027-02", null],
  ])("%s → %s", (month, expected) => {
    expect(carrySource(month, "2026-12")).toBe(expected);
  });
});
