import { describe, expect, it } from "vitest";
import { budgetStatus, categoryBar } from "./bar";

describe("categoryBar", () => {
  it("fills against the cap and flags spending past it", () => {
    expect(categoryBar({ spent: 25000, cap: 50000, average: 40000 }, 99999)).toEqual({ fill: 50, tick: null, over: false, near: false });
    expect(categoryBar({ spent: 60000, cap: 50000, average: 0 }, 99999)).toEqual({ fill: 100, tick: null, over: true, near: false });
  });

  it("warns from 85% of the cap up to it", () => {
    expect(categoryBar({ spent: 42500, cap: 50000, average: 0 }, 99999).near).toBe(true);
    expect(categoryBar({ spent: 50000, cap: 50000, average: 0 }, 99999).near).toBe(true);
    expect(categoryBar({ spent: 42499, cap: 50000, average: 0 }, 99999).near).toBe(false);
  });

  it("marks the average with headroom while the month is below it", () => {
    expect(categoryBar({ spent: 40000, cap: null, average: 80000 }, 99999)).toEqual({ fill: 40, tick: 80, over: false, near: false });
  });

  it("runs past the average when the month spent more than usual, without flagging it", () => {
    expect(categoryBar({ spent: 20000, cap: null, average: 10000 }, 99999)).toEqual({ fill: 100, tick: 50, over: false, near: false });
  });

  it("falls back to the biggest spending shown without a cap or an average", () => {
    expect(categoryBar({ spent: 5000, cap: null, average: 0 }, 20000)).toEqual({ fill: 25, tick: null, over: false, near: false });
  });
});

describe("budgetStatus", () => {
  it("is near from 85% of the cap up to it, over past it", () => {
    expect(budgetStatus(42499, 50000)).toBe("under");
    expect(budgetStatus(42500, 50000)).toBe("near");
    expect(budgetStatus(50000, 50000)).toBe("near");
    expect(budgetStatus(50001, 50000)).toBe("over");
  });
});
