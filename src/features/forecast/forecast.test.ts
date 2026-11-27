import { describe, expect, it } from "vitest";
import { accumulate, estimate, forecastMonth, salaryExtras, type MonthForecastInput } from "./forecast";

const base: MonthForecastInput = {
  month: "2027-01",
  categories: [],
  caps: new Map(),
  committed: new Map(),
  recurringIncome: [],
  planned: [],
  receivable: [],
  payable: [],
  plannedExpense: [],
};

const category = (id: string | null, history: number[], method: "median6" | "avg3" | "none" = "avg3") => ({
  id,
  name: id ?? "Sem categoria",
  color: "#000000",
  method,
  history,
});

describe("estimate", () => {
  it("takes the median of the last 6 months", () => {
    expect(estimate("median6", [368976, 241517, 406465, 386868, 731987, 386868])).toBe(386868);
  });

  it("averages the last 3 months, zeros included", () => {
    expect(estimate("avg3", [99999, 0, 30000, 0, 60000])).toBe(30000);
  });

  it("is zero when not projected or without history", () => {
    expect(estimate("none", [1000])).toBe(0);
    expect(estimate("avg3", [])).toBe(0);
  });
});

describe("forecastMonth", () => {
  it("projects income and spending categories by their history", () => {
    const f = forecastMonth({
      ...base,
      categories: [category("salary", [400000, 400000, 400000], "median6"), category("food", [-90000, -60000, -60000])],
    });
    expect(f.income.categories.map((l) => [l.categoryId, l.amount, l.basis])).toEqual([["salary", 400000, "median6"]]);
    expect(f.expense.categories.map((l) => [l.categoryId, l.amount])).toEqual([["food", 70000]]);
    expect(f.balance).toBe(330000);
  });

  it("counts committed money once: the estimate only adds what goes past it", () => {
    const f = forecastMonth({
      ...base,
      categories: [category("subs", [-34600, -34600, -34600]), category("shop", [-20000, -20000, -20000])],
      committed: new Map([
        ["subs", { installments: 0, fixed: 14300 }],
        ["shop", { installments: 50000, fixed: 0 }],
      ]),
    });
    expect(f.expense.fixed).toBe(14300);
    expect(f.expense.installments).toBe(50000);
    expect(f.expense.categories.map((l) => [l.categoryId, l.amount])).toEqual([["subs", 20300]]);
    expect(f.expense.total).toBe(84600);
  });

  it("uses the cap instead of the history, with what's committed inside it", () => {
    const f = forecastMonth({
      ...base,
      categories: [category("food", [-200000, -200000, -200000])],
      caps: new Map([["food", 100000]]),
      committed: new Map([["food", { installments: 30000, fixed: 0 }]]),
    });
    expect(f.expense.categories).toEqual([{ categoryId: "food", name: "food", color: "#000000", amount: 70000, basis: "cap" }]);
    expect(f.expense.total).toBe(100000);
  });

  it("keeps recurring items out of the cap: they come on top of it", () => {
    const f = forecastMonth({
      ...base,
      categories: [category("food", [-200000, -200000, -200000])],
      caps: new Map([["food", 100000]]),
      committed: new Map([["food", { installments: 30000, fixed: 20000 }]]),
    });
    expect(f.expense.categories.map((l) => l.amount)).toEqual([70000]);
  });

  it("takes the subcategories' caps as a floor when the parent has none", () => {
    const run = (history: number[]) =>
      forecastMonth({ ...base, categories: [category("transport", history)], childCaps: new Map([["transport", 75000]]) })
        .expense.categories.map((l) => [l.amount, l.basis]);
    expect(run([-50000, -50000, -50000])).toEqual([[75000, "cap"]]);
    expect(run([-90000, -90000, -90000])).toEqual([[90000, "avg3"]]);
  });

  it("leaves out categories not projected and income without a category", () => {
    const f = forecastMonth({
      ...base,
      categories: [category("yield", [2400, 2400, 2400], "none"), category(null, [50000, 50000, 50000])],
    });
    expect(f.income.total).toBe(0);
    expect(f.expense.total).toBe(0);
  });

  it("projects uncategorized outflows", () => {
    const f = forecastMonth({ ...base, categories: [category(null, [-30000, -30000, -30000])] });
    expect(f.expense.categories.map((l) => [l.categoryId, l.amount])).toEqual([[null, 30000]]);
  });

  it("adds fixed and planned income, and dated debts", () => {
    const f = forecastMonth({
      ...base,
      categories: [category("salary", [400000, 400000, 400000], "median6")],
      recurringIncome: [{ name: "Salário", amount: 380000, categoryId: "salary" }],
      planned: [{ name: "13º", amount: 200000 }],
      receivable: [{ name: "Ana", amount: 5000 }],
      payable: [{ name: "Ano novo", amount: 28000 }],
      plannedExpense: [{ name: "Viagem · Hospedagem", amount: 200000 }],
    });
    expect(f.income.categories.map((l) => l.amount)).toEqual([20000]);
    expect(f.income.total).toBe(605000);
    expect(f.expense.total).toBe(228000);
  });
});

describe("accumulate", () => {
  it("runs the balances", () => {
    const months = [
      forecastMonth({ ...base, planned: [{ name: "a", amount: 100 }] }),
      forecastMonth({ ...base, payable: [{ name: "b", amount: 300 }] }),
    ];
    expect(accumulate(months).map((m) => m.cumulative)).toEqual([100, -200]);
  });
});

describe("salaryExtras", () => {
  it("splits the 13th in November and December and adds the vacation third", () => {
    expect(salaryExtras({ salary: 400001, year: 2026, vacationMonth: 3 })).toEqual([
      { month: "2026-03", name: "1/3 de férias", amount: 133334 },
      { month: "2026-11", name: "13º salário (1ª parcela)", amount: 200001 },
      { month: "2026-12", name: "13º salário (2ª parcela)", amount: 200000 },
    ]);
  });

  it("has no vacation third without a vacation month", () => {
    expect(salaryExtras({ salary: 100000, year: 2027, vacationMonth: null }).map((e) => e.month)).toEqual(["2027-11", "2027-12"]);
  });
});
