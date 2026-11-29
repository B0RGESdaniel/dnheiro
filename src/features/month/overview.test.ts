import { describe, expect, it } from "vitest";
import { leftState, nextOnDayOfMonth } from "./overview";

describe("nextOnDayOfMonth", () => {
  it.each([
    ["2026-11-24", 4, "2026-12-04"],
    ["2026-11-04", 4, "2026-11-04"],
    ["2026-11-03", 4, "2026-11-04"],
    ["2026-12-20", 4, "2027-01-04"],
    ["2027-02-01", 31, "2027-02-28"],
  ])("%s, day %d → %s", (today, day, expected) => {
    expect(nextOnDayOfMonth(today, day)).toBe(expected);
  });
});

describe("leftState", () => {
  it("asks for the income when none is typed and nothing came in", () => {
    expect(leftState({ incomeTyped: false, received: 0, free: -250000, left: -250000 })).toEqual({ kind: "no-income" });
  });

  it("uses what came in when no income is typed", () => {
    expect(leftState({ incomeTyped: false, received: 500000, free: 200000, left: 150000 })).toEqual({ kind: "within", left: 150000, free: 200000 });
  });

  it("reports how far past the free amount the month is", () => {
    expect(leftState({ incomeTyped: true, received: 0, free: 300000, left: -23000 })).toEqual({ kind: "over", over: 23000, free: 300000 });
  });

  it("flags fixed items and funds taking more than the income", () => {
    expect(leftState({ incomeTyped: true, received: 0, free: -20000, left: -45000 })).toEqual({ kind: "overcommitted", short: 20000 });
  });

  it("is within at exactly zero left", () => {
    expect(leftState({ incomeTyped: true, received: 0, free: 300000, left: 0 }).kind).toBe("within");
  });
});
