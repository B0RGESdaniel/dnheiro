import { describe, expect, it } from "vitest";
import {
  allocatedValue,
  assetMonthlyRate,
  coverageMonths,
  milestonesReached,
  nextStep,
  reserveBalance,
  reserveGathered,
  reserveMonthlyRate,
  savingsPace,
  shareFits,
  undecidedInvestments,
} from "./reserve";

describe("savingsPace", () => {
  it("splits what's missing over the months left, this one included, rounding up", () => {
    expect(savingsPace({ targetAmount: 1000000, targetMonth: "2027-12", balance: 300000 }, "2026-11")).toEqual({
      remaining: 700000,
      monthsLeft: 14,
      perMonth: 50000,
      perMonthWithYield: 50000,
      status: "active",
    });
    expect(savingsPace({ targetAmount: 1000, targetMonth: "2026-12", balance: 0 }, "2026-11").perMonth).toBe(500);
    expect(savingsPace({ targetAmount: 1001, targetMonth: "2027-01", balance: 0 }, "2026-11").perMonth).toBe(334);
  });

  it("counts the target month itself", () => {
    expect(savingsPace({ targetAmount: 900, targetMonth: "2026-11", balance: 0 }, "2026-11")).toMatchObject({
      monthsLeft: 1,
      perMonth: 900,
      status: "active",
    });
  });

  it("is reached once gathered covers the target, and overdue after its month", () => {
    expect(savingsPace({ targetAmount: 900, targetMonth: "2026-01", balance: 1200 }, "2026-11")).toMatchObject({
      remaining: 0,
      status: "reached",
    });
    expect(savingsPace({ targetAmount: 900, targetMonth: "2026-10", balance: 100 }, "2026-11")).toEqual({
      remaining: 800,
      monthsLeft: 0,
      perMonth: 0,
      perMonthWithYield: 0,
      status: "overdue",
    });
  });

  it("has no monthly pace without a deadline", () => {
    expect(savingsPace({ targetAmount: 3000000, targetMonth: null, balance: 1000000 }, "2026-11")).toEqual({
      remaining: 2000000,
      monthsLeft: null,
      perMonth: 0,
      perMonthWithYield: 0,
      status: "open",
    });
  });

  it("counts what the project spent as gathered", () => {
    expect(savingsPace({ targetAmount: 1000, targetMonth: "2026-12", balance: 200, spent: 400 }, "2026-11")).toMatchObject({
      remaining: 400,
      perMonth: 200,
    });
  });

  it("asks less per month when the money yields", () => {
    // Mochilão: R$ 25.000 by Jun/2028 with R$ 806 saved, 1% a month.
    const pace = savingsPace({ targetAmount: 2500000, targetMonth: "2028-06", balance: 80600 }, "2026-11", 0.01);
    expect(pace.perMonth).toBe(120970);
    expect(pace.perMonthWithYield).toBe(109072);
    // The deposits plus the yield land on the target.
    let total = 80600;
    for (let m = 0; m < 20; m++) total = total * 1.01 + pace.perMonthWithYield;
    expect(total).toBeGreaterThanOrEqual(2500000);
    expect(total).toBeLessThan(2500030);
  });

  it("needs nothing more when the balance alone will grow into the target", () => {
    expect(savingsPace({ targetAmount: 1100, targetMonth: "2027-10", balance: 1000 }, "2026-11", 0.01).perMonthWithYield).toBe(0);
  });
});

describe("reserveBalance", () => {
  it("adds each allocated share to the manual amount", () => {
    expect(reserveBalance(10000, [{ balance: 51537, shareBp: 10000 }, { balance: 60000, shareBp: 2500 }])).toBe(76537);
    expect(reserveBalance(0, [])).toBe(0);
    expect(allocatedValue(333, 5000)).toBe(167);
  });
});

describe("reserveGathered", () => {
  it("adds what the project spent, net of what came back", () => {
    expect(reserveGathered(150000, -150000)).toEqual({ spent: 150000, gathered: 300000 });
    expect(reserveGathered(150000, 70800)).toEqual({ spent: 0, gathered: 150000 });
  });
});

describe("shareFits", () => {
  it("keeps an investment's shares at 100% or less", () => {
    expect(shareFits([], 10000)).toBe(true);
    expect(shareFits([6000], 4000)).toBe(true);
    expect(shareFits([6000], 4001)).toBe(false);
    expect(shareFits([], 0)).toBe(false);
  });
});

describe("undecidedInvestments", () => {
  const inv = (id: string, type: string, balance: number) => ({ id, type, balance });

  it("asks only about fixed income with money in it and no decision yet", () => {
    const list = [inv("a", "FIXED_INCOME", 50000), inv("b", "FIXED_INCOME", 0), inv("c", "EQUITY", 46728), inv("d", "FIXED_INCOME", 20797)];
    expect(undecidedInvestments(list, new Set(["d"])).map((i) => i.id)).toEqual(["a"]);
  });
});

describe("milestones", () => {
  const steps = [
    { id: "a", amount: 500000, reachedOn: "2026-10-01" },
    { id: "b", amount: 1000000, reachedOn: null },
    { id: "c", amount: 1500000, reachedOn: null },
  ];

  it("records the ones gathered covers, once", () => {
    expect(milestonesReached(steps, 1200000)).toEqual(["b"]);
    expect(milestonesReached(steps, 400000)).toEqual([]);
  });

  it("points at the next unreached step, or the target", () => {
    expect(nextStep(steps, 2500000)).toBe(1000000);
    expect(nextStep([], 2500000)).toBe(2500000);
    expect(nextStep(steps, 800000)).toBe(800000);
  });
});

describe("coverageMonths", () => {
  it("is the balance over the average monthly spending", () => {
    expect(coverageMonths(1000000, 400000)).toBe(2.5);
    expect(coverageMonths(1000000, 300000)).toBe(3.3);
    expect(coverageMonths(1000000, 0)).toBeNull();
  });
});

describe("assetMonthlyRate", () => {
  const cdi = 0.1365;

  it("applies the share of the CDI to its daily rate", () => {
    expect(assetMonthlyRate({ rate: 100, rateType: "CDI" }, cdi)).toBeCloseTo(0.01072, 5);
    // 115% do CDI yields more than 115% of the annual CDI compounded: 15,85% a.a.
    const monthly = assetMonthlyRate({ rate: 115, rateType: "CDI" }, cdi)!;
    expect((1 + monthly) ** 12 - 1).toBeCloseTo(0.1585, 3);
  });

  it("takes a fixed rate as it is and gives up on what it can't know", () => {
    expect((1 + assetMonthlyRate({ rate: 12, rateType: "PRE" }, null)!) ** 12).toBeCloseTo(1.12, 6);
    expect(assetMonthlyRate({ rate: 100, rateType: "CDI" }, null)).toBeNull();
    expect(assetMonthlyRate({ rate: 6, rateType: "IPCA" }, cdi)).toBeNull();
    expect(assetMonthlyRate({ rate: null, rateType: null }, cdi)).toBeNull();
  });
});

describe("reserveMonthlyRate", () => {
  const cdi = 0.1365;
  const at100 = assetMonthlyRate({ rate: 100, rateType: "CDI" }, cdi)!;
  const at115 = assetMonthlyRate({ rate: 115, rateType: "CDI" }, cdi)!;

  it("weights the assets' rates by the value allocated", () => {
    const rate = reserveMonthlyRate(
      [
        { value: 30000, rate: 100, rateType: "CDI" },
        { value: 10000, rate: 115, rateType: "CDI" },
      ],
      0,
      cdi,
    );
    expect(rate).toBeCloseTo((3 * at100 + at115) / 4, 10);
  });

  it("counts money kept by hand and unknown assets as not yielding", () => {
    expect(reserveMonthlyRate([{ value: 10000, rate: 100, rateType: "CDI" }], 10000, cdi)).toBeCloseTo(at100 / 2, 10);
    expect(reserveMonthlyRate([{ value: 10000, rate: null, rateType: null }], 0, cdi)).toBe(0);
    expect(reserveMonthlyRate([], 0, cdi)).toBe(0);
  });
});
