import { describe, expect, it } from "vitest";
import { allocation, savingsPace } from "./savings";

describe("savingsPace", () => {
  it("splits what's missing over the months left, this one included, rounding up", () => {
    expect(savingsPace({ targetAmount: 1000000, targetMonth: "2027-12", savedAmount: 300000 }, "2026-11")).toEqual({
      remaining: 700000,
      monthsLeft: 14,
      perMonth: 50000,
      status: "active",
    });
    expect(savingsPace({ targetAmount: 1000, targetMonth: "2026-12", savedAmount: 0 }, "2026-11").perMonth).toBe(500);
    expect(savingsPace({ targetAmount: 1001, targetMonth: "2027-01", savedAmount: 0 }, "2026-11").perMonth).toBe(334);
  });

  it("counts the target month itself", () => {
    expect(savingsPace({ targetAmount: 900, targetMonth: "2026-11", savedAmount: 0 }, "2026-11")).toMatchObject({
      monthsLeft: 1,
      perMonth: 900,
      status: "active",
    });
  });

  it("is reached once saved covers the target, and overdue after its month", () => {
    expect(savingsPace({ targetAmount: 900, targetMonth: "2026-01", savedAmount: 1200 }, "2026-11")).toMatchObject({
      remaining: 0,
      status: "reached",
    });
    expect(savingsPace({ targetAmount: 900, targetMonth: "2026-10", savedAmount: 100 }, "2026-11")).toEqual({
      remaining: 800,
      monthsLeft: 0,
      perMonth: 0,
      status: "overdue",
    });
  });
});

describe("allocation", () => {
  it("compares the goals' set-aside amounts with what is invested", () => {
    expect(allocation(500000, [300000, 100000])).toEqual({
      invested: 500000,
      allocated: 400000,
      free: 100000,
      overAllocated: false,
    });
    expect(allocation(200000, [300000])).toMatchObject({ free: -100000, overAllocated: true });
  });
});
