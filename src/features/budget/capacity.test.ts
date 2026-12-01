import { describe, expect, it } from "vitest";
import { debtsInMonth, expectedClose, monthCapacity, resolveTarget, targetSuggestions } from "./capacity";

describe("monthCapacity", () => {
  it("is carry + income − fixed − target, negative when not even the target fits", () => {
    expect(monthCapacity({ carry: 0, income: 386868, fixed: 104726, target: 230000 })).toBe(52142);
    expect(monthCapacity({ carry: -191534, income: 557351, fixed: 132726, target: 257531 })).toBe(-24440);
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

describe("expectedClose", () => {
  const base = { carry: 0, income: 500000, fixed: 100000, target: 300000, spent: 0, saved: 0 };

  it("leaves what fits to set aside when the month spends its target and deposits nothing (Dec/2026)", () => {
    // Vindo de −1.348,46 + renda 5.573,51 − fixos 1.327,26; alvo 2.460.
    expect(expectedClose({ ...base, carry: -134846, income: 557351, fixed: 132726, target: 246000 })).toBe(43779);
  });

  it("takes out what was already deposited", () => {
    expect(expectedClose({ ...base, saved: 60000 })).toBe(40000);
  });

  it("counts the spending once it passes the target", () => {
    expect(expectedClose({ ...base, spent: 350000 })).toBe(50000);
  });

  it("caps the day-to-day at what the month has", () => {
    expect(expectedClose({ ...base, income: 300000 })).toBe(0);
  });

  it("goes negative when deposits pass what fits", () => {
    expect(expectedClose({ ...base, saved: 150000 })).toBe(-50000);
  });
});
