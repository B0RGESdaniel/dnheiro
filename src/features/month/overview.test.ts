import { describe, expect, it } from "vitest";
import { categoryBar, leftState, nextOnDayOfMonth } from "./overview";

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
  it("asks for the salary when none is set and nothing came in", () => {
    expect(leftState({ salarySet: false, received: 0, free: -250000, left: -250000, target: 0 })).toEqual({ kind: "no-income" });
  });

  it("uses what came in when no salary is set", () => {
    expect(leftState({ salarySet: false, received: 500000, free: 200000, left: 150000, target: 0 })).toEqual({ kind: "within", left: 150000, free: 200000 });
  });

  it("reports how far past the free amount the month is", () => {
    expect(leftState({ salarySet: true, received: 0, free: 300000, left: -23000, target: 300000 })).toEqual({ kind: "over", over: 23000, free: 300000 });
  });

  it("flags fixed items and funds taking more than the income", () => {
    expect(leftState({ salarySet: true, received: 0, free: -20000, left: -45000, target: 230000 })).toEqual({ kind: "overcommitted", short: 20000 });
  });

  it("flags a month with less for the day-to-day than the target", () => {
    expect(leftState({ salarySet: true, received: 0, free: 62608, left: 21408, target: 232000 })).toEqual({ kind: "short", left: 21408, free: 62608, missing: 169392 });
  });

  it("is within at exactly zero left", () => {
    expect(leftState({ salarySet: true, received: 0, free: 300000, left: 0, target: 300000 }).kind).toBe("within");
  });
});

describe("categoryBar", () => {
  it("fills against the cap and flags spending past it", () => {
    expect(categoryBar({ spent: 25000, cap: 50000, average: 40000 }, 99999)).toEqual({ fill: 50, tick: null, over: false });
    expect(categoryBar({ spent: 60000, cap: 50000, average: 0 }, 99999)).toEqual({ fill: 100, tick: null, over: true });
  });

  it("marks the average with headroom while the month is below it", () => {
    expect(categoryBar({ spent: 40000, cap: null, average: 80000 }, 99999)).toEqual({ fill: 40, tick: 80, over: false });
  });

  it("runs past the average when the month spent more than usual, without flagging it", () => {
    expect(categoryBar({ spent: 20000, cap: null, average: 10000 }, 99999)).toEqual({ fill: 100, tick: 50, over: false });
  });

  it("falls back to the biggest spending shown without a cap or an average", () => {
    expect(categoryBar({ spent: 5000, cap: null, average: 0 }, 20000)).toEqual({ fill: 25, tick: null, over: false });
  });
});
