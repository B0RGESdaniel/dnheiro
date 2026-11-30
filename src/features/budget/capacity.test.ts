import { describe, expect, it } from "vitest";
import { allocateFunds, debtsInMonth, monthCapacity, resolveTarget, targetSuggestions } from "./capacity";

describe("monthCapacity", () => {
  it("is carry + income − fixed − target, negative when not even the target fits", () => {
    expect(monthCapacity({ carry: 0, income: 386868, fixed: 104726, target: 230000 })).toBe(52142);
    expect(monthCapacity({ carry: -191534, income: 557351, fixed: 132726, target: 257531 })).toBe(-24440);
  });
});

describe("allocateFunds", () => {
  const funds = [
    { id: "trip", asks: 62465 },
    { id: "backpack", asks: 124974 },
    { id: "invest", asks: 0 },
  ];

  it("fills the funds in order: the first is protected, the last waits", () => {
    const { byFund, slack } = allocateFunds(100000, funds);
    expect(Object.fromEntries(byFund)).toEqual({ trip: 62465, backpack: 37535, invest: 0 });
    expect(slack).toBe(0);
  });

  it("leaves what no fund asks as slack", () => {
    const { byFund, slack } = allocateFunds(250000, funds);
    expect(Object.fromEntries(byFund)).toEqual({ trip: 62465, backpack: 124974, invest: 0 });
    expect(slack).toBe(62561);
  });

  it("gives nothing when the capacity is negative", () => {
    const { byFund, slack } = allocateFunds(-24440, funds);
    expect([...byFund.values()]).toEqual([0, 0, 0]);
    expect(slack).toBe(0);
  });
});

describe("resolveTarget", () => {
  it("takes the month's own target over the default", () => {
    const lines = [
      { month: null, amount: 230000 },
      { month: "2026-12", amount: 300000 },
    ];
    expect(resolveTarget(lines, "2026-11")).toEqual({ amount: 230000, source: "default", defaultAmount: null });
    expect(resolveTarget(lines, "2026-12")).toEqual({ amount: 300000, source: "month", defaultAmount: 230000 });
    expect(resolveTarget([], "2026-12")).toBeNull();
  });
});

describe("targetSuggestions", () => {
  it("offers the average and a 10% cut, rounded to R$ 10", () => {
    expect(targetSuggestions(257531)).toEqual({ average: 258000, cut: 232000 });
  });
});

describe("debtsInMonth", () => {
  const debt = (over: Partial<Parameters<typeof debtsInMonth>[0][number]>) => ({
    direction: "out" as const,
    remaining: 28000,
    dueDate: "2026-12-15",
    split: false,
    status: "open" as const,
    ...over,
  });

  it("counts open debts due in the month, payable and receivable", () => {
    const list = [debt({}), debt({ direction: "in", remaining: 5000, dueDate: "2026-12-02" })];
    const { payable, receivable } = debtsInMonth(list, "2026-12", "2026-11");
    expect(payable.map((d) => d.remaining)).toEqual([28000]);
    expect(receivable.map((d) => d.remaining)).toEqual([5000]);
    expect(debtsInMonth(list, "2027-01", "2026-11").payable).toEqual([]);
  });

  it("puts the overdue ones in the current month only", () => {
    const late = [debt({ dueDate: "2026-10-01" })];
    expect(debtsInMonth(late, "2026-11", "2026-11").payable).toHaveLength(1);
    expect(debtsInMonth(late, "2026-12", "2026-11").payable).toHaveLength(0);
  });

  it("leaves out splits, debts without a date and the ones settled or closed", () => {
    const list = [
      debt({ split: true, direction: "in" }),
      debt({ dueDate: null }),
      debt({ status: "settled", remaining: 0 }),
      debt({ status: "closed" }),
    ];
    const { payable, receivable } = debtsInMonth(list, "2026-12", "2026-11");
    expect([...payable, ...receivable]).toEqual([]);
  });
});
