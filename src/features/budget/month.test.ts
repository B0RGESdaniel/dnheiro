import { describe, expect, it } from "vitest";
import type { BudgetLine } from "./budget";
import { averageSpent, averageWindow, budgetMonth, dailySpent, historyOf, yearTotals, type BudgetCategory, type BudgetGroup } from "./month";

const cat = (id: string, more: Partial<BudgetCategory> = {}): BudgetCategory => ({ id, name: id, color: "#000000", groupId: null, excluded: false, ...more });
const line = (ownerId: string, amount: number, month: string | null = null): BudgetLine => ({ id: crypto.randomUUID(), month, ownerId, amount });
const group = (id: string, position = 0): BudgetGroup => ({ id, name: id, position });

const run = (input: Partial<Omit<Parameters<typeof budgetMonth>[0], "nets">> & { nets: Record<string, number> }) =>
  budgetMonth({
    categories: [],
    groups: [],
    uncategorized: { inflow: 0, outflow: 0 },
    categoryLines: [],
    groupLines: [],
    month: "2026-12",
    ...input,
    nets: new Map(Object.entries(input.nets)),
  });

describe("budgetMonth", () => {
  it("a refund in the category lowers its spending", () => {
    const m = run({ categories: [cat("food")], nets: { food: -30000 + 5000 }, categoryLines: [line("food", 70000)] });
    expect(m.ungrouped[0]).toMatchObject({ spent: 25000, income: 0, left: 45000 });
    expect(m.totals).toEqual({ spent: 25000, income: 0, budget: 70000, left: 45000 });
  });

  it("a category whose net is an inflow goes to income and spent nothing", () => {
    const m = run({ categories: [cat("salary"), cat("food")], nets: { salary: 386868, food: -10000 } });
    expect(m.ungrouped.find((c) => c.id === "salary")).toMatchObject({ spent: 0, income: 386868 });
    expect(m.totals.income).toBe(386868);
    expect(m.totals.spent).toBe(10000);
  });

  it("an excluded category is out of spending, income and the budget, and listed apart", () => {
    const m = run({
      categories: [cat("food"), cat("invest", { excluded: true })],
      nets: { food: -10000, invest: -50000 },
      categoryLines: [line("invest", 99999)],
    });
    expect(m.ungrouped.map((c) => c.id)).toEqual(["food"]);
    expect(m.excluded).toEqual([expect.objectContaining({ id: "invest", spent: 50000, budget: null })]);
    expect(m.totals).toEqual({ spent: 10000, income: 0, budget: 0, left: -10000 });
  });

  it("a group adds its categories' budgets and its unassigned budget", () => {
    const m = run({
      groups: [group("transport")],
      categories: [cat("uber", { groupId: "transport" }), cat("fuel", { groupId: "transport" }), cat("food")],
      nets: { uber: -31165, fuel: -2908, food: -1000 },
      categoryLines: [line("uber", 30000), line("food", 70000)],
      groupLines: [line("transport", 20000)],
    });
    const [g] = m.groups;
    expect(g).toMatchObject({ spent: 34073, budget: 50000, left: 15927, unassigned: { amount: 20000 } });
    expect(g!.categories.map((c) => c.id)).toEqual(["fuel", "uber"]);
    expect(m.ungrouped.map((c) => c.id)).toEqual(["food"]);
    expect(m.totals.budget).toBe(120000);
  });

  it("a group without any budget has none, and its spending still counts", () => {
    const m = run({ groups: [group("fixed")], categories: [cat("subs", { groupId: "fixed" })], nets: { subs: -16458 } });
    expect(m.groups[0]).toMatchObject({ spent: 16458, budget: null, left: null, unassigned: null });
    expect(m.totals).toMatchObject({ spent: 16458, budget: 0 });
  });

  it("a month's line overrides the default, for categories and groups", () => {
    const m = run({
      groups: [group("g")],
      categories: [cat("food", { groupId: "g" })],
      nets: {},
      categoryLines: [line("food", 70000), line("food", 90000, "2026-12")],
      groupLines: [line("g", 10000), line("g", 0, "2026-12")],
    });
    expect(m.groups[0]!.categories[0]!.budget).toEqual({ amount: 90000, source: "month", defaultAmount: 70000 });
    expect(m.groups[0]!.budget).toBe(90000);
  });

  it("uncategorized money: outflows are spending, inflows income", () => {
    const m = run({ nets: {}, uncategorized: { inflow: 20000, outflow: -7000 } });
    expect(m.uncategorized).toEqual({ spent: 7000, income: 20000 });
    expect(m.totals).toMatchObject({ spent: 7000, income: 20000 });
  });

  it("a category pointing at a missing group is ungrouped; groups go by position", () => {
    const m = run({ groups: [group("b", 1), group("a", 2)], categories: [cat("x", { groupId: "gone" })], nets: {} });
    expect(m.ungrouped.map((c) => c.id)).toEqual(["x"]);
    expect(m.groups.map((g) => g.id)).toEqual(["b", "a"]);
  });
});

describe("dailySpent", () => {
  it("accumulates the spending categories with their refunds and the uncategorized outflows", () => {
    const nets = new Map([
      ["food", -9000],
      ["salary", 300000],
    ]);
    const rows = [
      { date: "2026-11-01", categoryId: "food", net: -5000, outflow: -5000 },
      { date: "2026-11-01", categoryId: "salary", net: 300000, outflow: 0 },
      { date: "2026-11-02", categoryId: null, net: 1000, outflow: -2000 },
      { date: "2026-11-03", categoryId: "food", net: -4000, outflow: -6000 },
    ];
    expect(dailySpent(rows, nets, 4)).toEqual([5000, 7000, 11000, 11000]);
  });
});

describe("averageWindow", () => {
  it("takes the last complete months", () => {
    expect(averageWindow("2027-03", "2026-09", 3)).toEqual({ from: "2026-12", count: 3 });
  });

  it("starts no earlier than the categorized history", () => {
    expect(averageWindow("2026-11", "2026-09", 3)).toEqual({ from: "2026-09", count: 2 });
  });

  it("is empty before a complete categorized month", () => {
    expect(averageWindow("2026-09", "2026-09", 3)).toBeNull();
  });
});

describe("history", () => {
  const months = (["2026-10", "2026-11", "2026-12"] as const).map((month, i) => ({
    month,
    ...run({
      month,
      groups: [group("g")],
      categories: [cat("uber", { groupId: "g" }), cat("food")],
      nets: { uber: -1000 * (i + 1), food: -500 },
      categoryLines: [line("food", 700)],
    }),
  }));

  it("follows a category or a group month by month", () => {
    expect(historyOf(months, { categoryId: "food" })).toEqual([
      { month: "2026-10", spent: 500, budget: 700 },
      { month: "2026-11", spent: 500, budget: 700 },
      { month: "2026-12", spent: 500, budget: 700 },
    ]);
    expect(historyOf(months, { groupId: "g" }).map((p) => [p.spent, p.budget])).toEqual([
      [1000, null],
      [2000, null],
      [3000, null],
    ]);
  });

  it("totals by year and averages the complete months", () => {
    const points = [
      { month: "2025-12", spent: 100, budget: null },
      { month: "2026-01", spent: 200, budget: null },
      { month: "2026-02", spent: 400, budget: null },
      { month: "2026-03", spent: 999, budget: null },
    ];
    expect(yearTotals(points)).toEqual([
      { year: "2026", spent: 1599 },
      { year: "2025", spent: 100 },
    ]);
    expect(averageSpent(points, "2026-03", 2)).toBe(300);
    expect(averageSpent(points.slice(3), "2026-03", 3)).toBeNull();
  });
});
