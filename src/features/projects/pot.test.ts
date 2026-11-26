import { describe, expect, it } from "vitest";
import { allocation, investmentLabel, potBalance, potGathered, savingsPace, undecidedInvestments } from "./pot";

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

describe("savingsPace without a deadline", () => {
  it("has no monthly pace: open until reached", () => {
    expect(savingsPace({ targetAmount: 3000000, targetMonth: null, savedAmount: 1000000 }, "2026-11")).toEqual({
      remaining: 2000000,
      monthsLeft: null,
      perMonth: 0,
      status: "open",
    });
    expect(savingsPace({ targetAmount: 3000000, targetMonth: null, savedAmount: 3000000 }, "2026-11").status).toBe("reached");
  });
});

describe("potBalance", () => {
  it("adds linked balances to the manual amount", () => {
    expect(potBalance(10000, [51537, 59769])).toBe(121306);
    expect(potBalance(0, [])).toBe(0);
    expect(potBalance(60000, [])).toBe(60000);
  });
});

describe("undecidedInvestments", () => {
  const inv = (id: string, type: string, balance: number) => ({ id, type, balance });

  it("asks only about fixed income with money in it and no decision yet", () => {
    const list = [
      inv("a", "FIXED_INCOME", 50000),
      inv("b", "FIXED_INCOME", 0),
      inv("c", "EQUITY", 46728),
      inv("d", "FIXED_INCOME", 20797),
    ];
    expect(undecidedInvestments(list, new Set(["d"])).map((i) => i.id)).toEqual(["a"]);
  });
});

describe("investmentLabel", () => {
  it("drops the issuer's legal name and adds the rate", () => {
    expect(
      investmentLabel({
        name: "CDB - NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO, FINANCIAMENTO E INVESTIMENTO",
        rate: 115,
        rateType: "CDI",
      }),
    ).toBe("CDB 115% do CDI");
    expect(investmentLabel({ name: "LCA - BANCO ORIGINAL S/A", rate: 95.5, rateType: "CDI" })).toBe("LCA 95,5% do CDI");
    expect(investmentLabel({ name: "XPML11", rate: null, rateType: null })).toBe("XPML11");
  });
});

describe("potGathered", () => {
  it("adds what the project spent, net of what came back", () => {
    expect(potGathered(150000, -150000)).toEqual({ spent: 150000, gathered: 300000 });
    expect(potGathered(150000, 70800)).toEqual({ spent: 0, gathered: 150000 });
  });
});
