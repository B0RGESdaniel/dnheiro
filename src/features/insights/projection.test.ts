import { describe, expect, it } from "vitest";
import {
  average,
  capacityByMonth,
  commitmentsByMonth,
  freedByMonth,
  goalAsks,
  planMonth,
  planVsUsual,
  balanceCut,
  median,
  projectBalance,
  restOfMonth,
  usualIncomeDay,
  type BalanceInput,
  type CommitRecurring,
} from "./projection";

const monthly = (more: Partial<CommitRecurring> = {}): CommitRecurring => ({
  cadence: "monthly",
  day: 10,
  month: null,
  windowDays: 3,
  startDate: "2026-01-10",
  endedAt: null,
  expectedAmount: 5000,
  categoryId: "subs",
  settledPeriods: new Set(),
  ...more,
});

describe("estimates", () => {
  it("averages, or has nothing without history", () => {
    expect(average([100, 200, 300])).toBe(200);
    expect(average([])).toBeNull();
  });

  it("takes the median of each month's biggest income day", () => {
    const rows = [
      { date: "2026-09-05", amount: 600000 },
      { date: "2026-09-20", amount: 10000 },
      { date: "2026-10-03", amount: 600000 },
      { date: "2026-11-06", amount: 600000 },
    ];
    expect(usualIncomeDay(rows)).toBe(5);
    expect(usualIncomeDay([])).toBeNull();
  });

  it("estimates only what is left of the current month", () => {
    // 10 of 30 days ahead: a third of 3000, while the month hasn't reached it.
    expect(restOfMonth(3000, 500, "2026-11-20")).toBe(1000);
    // Already spent 2500 of 3000: only 500 left.
    expect(restOfMonth(3000, 2500, "2026-11-20")).toBe(500);
    expect(restOfMonth(3000, 4000, "2026-11-20")).toBe(0);
  });
});

describe("commitmentsByMonth", () => {
  const months = ["2026-12", "2027-01", "2027-02"];

  it("counts recurring items not paid yet and installments still to come, by category", () => {
    const [dec, jan, feb] = commitmentsByMonth({
      months,
      recurring: [monthly({ settledPeriods: new Set(["2026-12"]) }), monthly({ categoryId: "rent", expectedAmount: 100000, endedAt: "2027-01-31" })],
      plans: [{ categoryId: "home", amount: 3000, description: "SOFA", upcoming: [{ date: "2026-12-15" }, { date: "2027-01-15" }] }],
    });
    expect([dec!.recurring, dec!.installments]).toEqual([100000, 3000]);
    expect([jan!.recurring, jan!.installments]).toEqual([105000, 3000]);
    expect([feb!.recurring, feb!.installments]).toEqual([5000, 0]);
    expect(jan!.byCategory.get("home")).toBe(3000);
  });

  it("counts a yearly item only in its month", () => {
    const yearly = monthly({ cadence: "yearly", month: 1, expectedAmount: 20000 });
    const [dec, jan] = commitmentsByMonth({ months, recurring: [yearly], plans: [] });
    expect(dec!.recurring).toBe(0);
    expect(jan!.recurring).toBe(20000);
  });

  it("frees an installment's amount the month after its last one", () => {
    const freed = freedByMonth([{ categoryId: null, amount: 3000, description: "SOFA", upcoming: [{ date: "2027-01-15" }] }], months);
    expect(freed).toEqual([{ month: "2027-02", amount: 3000, names: ["SOFA"] }]);
  });
});

describe("goalAsks", () => {
  it("stops asking once the goal reaches its target", () => {
    const goal = { saved: 0, remainingThisMonth: 400, askIn: (saved: number) => Math.min(500, Math.max(0, 1000 - saved)) };
    expect(goalAsks([goal], ["2026-12", "2027-01", "2027-02"])).toEqual([400, 500, 100]);
  });
});

describe("projectBalance", () => {
  const base: BalanceInput = {
    today: "2026-12-20",
    end: "2027-01-31",
    balance: 100000,
    known: [{ date: "2027-01-10", amount: -80000 }],
    income: { monthly: 50000, day: 5, receivedThisMonth: 50000 },
    variable: null,
    goals: [0, 10000],
  };

  it("adds income on its day, takes known outflows and goals, and finds each month's low", () => {
    const { points, lows } = projectBalance(base);
    expect(points[0]).toEqual({ date: "2026-12-20", balance: 100000 });
    expect(points.find((p) => p.date === "2027-01-05")!.balance).toBe(140000);
    expect(points.at(-1)!.balance).toBe(60000);
    expect(lows.find((l) => l.month === "2027-01")).toEqual({ month: "2027-01", date: "2027-01-10", balance: 60000 });
  });

  it("charges the debit share daily and the card share on the bill's due date", () => {
    const { points } = projectBalance({
      ...base,
      income: null,
      known: [],
      goals: [],
      end: "2027-01-31",
      variable: { monthly: 31000, spentThisMonth: 0, debitShare: 0.5, cards: [{ closingDay: 1, dueDay: 10, expectedClose: "2027-01-01", share: 1 }] },
    });
    const on = (d: string) => points.find((p) => p.date === d)!.balance;
    // December: 11 days ahead of 31, all of it left: 11000; half by debit over 11 days.
    expect(on("2026-12-31")).toBe(100000 - 5500);
    // The bill closing 1 Jan, due 10 Jan: December's card half and 1 Jan's; plus the 10th's own debit.
    expect(on("2027-01-10") - on("2027-01-09")).toBe(-5500 - 500 - 500);
  });
});

describe("planMonth", () => {
  it("adds commitments only beyond their budget, and those without one", () => {
    const plan = planMonth({
      month: "2027-01",
      income: 600000,
      budgets: new Map([
        ["subs", 30000],
        ["food", 200000],
        ["taxes", 50000],
      ]),
      commitments: new Map<string | null, number>([
        ["subs", 38000],
        ["food", 50000],
        ["health", 12000],
        ["taxes", 90000],
      ]),
      excluded: new Set(["taxes"]),
      goals: 180000,
    });
    expect(plan.budgets).toBe(230000);
    expect(plan.beyondBudget).toBe(8000 + 12000);
    expect(plan.planned).toBe(250000);
    expect(plan.left).toBe(600000 - 250000 - 180000);
    expect(plan.over.map((o) => o.categoryId)).toEqual(["health", "subs"]);
  });
});

describe("planVsUsual", () => {
  it("compares the plan with the median variable spending plus commitments, and whether it misses steadily", () => {
    const month = (food: number, fun: number, pharmacy: number) =>
      new Map<string | null, number>([
        ["food", food],
        ["fun", fun],
        ["pharmacy", pharmacy],
        ["taxes", 90000],
      ]);
    const gaps = planVsUsual({
      budgets: new Map([
        ["food", 100000],
        ["fun", 50000],
        ["subs", 30000],
        ["taxes", 10000],
      ]),
      commitments: new Map([["subs", 30000]]),
      variable: [month(140000, 15000, 0), month(150000, 10000, 0), month(90000, 20000, 60000)],
      excluded: new Set(["taxes"]),
    });
    expect(gaps).toEqual([
      { categoryId: "food", budgeted: true, planned: 100000, usual: 140000, steady: true },
      { categoryId: "fun", budgeted: true, planned: 50000, usual: 15000, steady: true },
    ]);
  });
});

describe("balanceCut", () => {
  const input = (balance: number): BalanceInput => ({
    today: "2026-12-01",
    end: "2027-02-28",
    balance,
    known: [],
    income: { monthly: 500000, day: 5, receivedThisMonth: 0 },
    variable: { monthly: 600000, spentThisMonth: 0, debitShare: 1, cards: [] },
    goals: [],
  });

  it("is zero when the scenario never goes below zero", () => {
    expect(balanceCut(input(1_000_000))).toBe(0);
  });

  it("finds the monthly cut that keeps it above zero", () => {
    const cut = balanceCut(input(100000))!;
    expect(cut).toBeGreaterThan(0);
    const low = (c: number) => Math.min(...projectBalance({ ...input(100000), variable: { ...input(0).variable!, monthly: 600000 - c } }).points.map((p) => p.balance));
    expect(low(cut)).toBeGreaterThanOrEqual(0);
    expect(low(cut - 1000)).toBeLessThan(0);
  });

  it("is null when even no variable spending would do", () => {
    expect(balanceCut({ ...input(0), known: [{ date: "2026-12-02", amount: -100000 }] })).toBeNull();
  });
});

describe("median", () => {
  it("ignores one odd month", () => {
    expect(median([100, 110, 900])).toBe(110);
    expect(median([100, 200])).toBe(150);
    expect(median([])).toBeNull();
  });
});

describe("capacityByMonth", () => {
  const month = (m: string, byCategory: [string | null, number][]) => ({ month: m, recurring: 0, installments: 0, byCategory: new Map(byCategory) });

  it("is income − variable − commitments, leaving excluded categories out", () => {
    const rows = capacityByMonth({
      income: 1000000,
      variable: 400000,
      commitments: [month("2027-01", [["rent", 300000], ["excluded", 50000], [null, 20000]]), month("2027-02", [["rent", 300000]])],
      excluded: new Set(["excluded"]),
      goals: [100000],
    });
    expect(rows).toEqual([
      { month: "2027-01", capacity: 280000, need: 100000 },
      { month: "2027-02", capacity: 300000, need: 0 },
    ]);
  });
});
