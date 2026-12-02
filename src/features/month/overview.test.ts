import { describe, expect, it } from "vitest";
import { categoryBar, nextOnDayOfMonth } from "./overview";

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
