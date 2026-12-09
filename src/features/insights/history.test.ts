import { describe, expect, it } from "vitest";
import {
  UNCATEGORIZED,
  UNGROUPED,
  buildMonthFacts,
  comparisonWindow,
  customWindow,
  delta,
  groupDrivers,
  monthsOf,
  presetWindow,
  resultSeries,
  summarize,
  type SpendingRow,
} from "./history";

describe("windows", () => {
  it("ends presets at the last closed month", () => {
    expect(presetWindow("3m", "2026-12")).toEqual({ from: "2026-09", to: "2026-11" });
    expect(presetWindow("12m", "2026-12")).toEqual({ from: "2025-12", to: "2026-11" });
    expect(presetWindow("ytd", "2026-12")).toEqual({ from: "2026-01", to: "2026-11" });
  });

  it("has no year-to-date window in January", () => {
    expect(presetWindow("ytd", "2027-01")).toBeNull();
  });

  it("orders and clamps a custom range to closed months", () => {
    expect(customWindow("2026-11", "2026-06", "2026-12")).toEqual({ from: "2026-06", to: "2026-11" });
    expect(customWindow("2026-10", "2027-03", "2026-12")).toEqual({ from: "2026-10", to: "2026-11" });
    expect(customWindow("2026-12", "2027-01", "2026-12")).toBeNull();
  });

  it("compares with the equal window before or a year before", () => {
    const w = { from: "2026-06", to: "2026-11" };
    expect(comparisonWindow(w, "prev")).toEqual({ from: "2025-12", to: "2026-05" });
    expect(comparisonWindow(w, "yoy")).toEqual({ from: "2025-06", to: "2025-11" });
    expect(monthsOf({ from: "2026-11", to: "2027-01" })).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
});

describe("buildMonthFacts", () => {
  const categories = [
    { id: "food", groupId: "home", excluded: false },
    { id: "fun", groupId: null, excluded: false },
    { id: "taxes", groupId: null, excluded: true },
    { id: "orphan", groupId: "gone", excluded: false },
  ];
  const row = (categoryId: string | null, net: number, kind: SpendingRow["kind"] = "other", month = "2026-10"): SpendingRow => ({ month, categoryId, kind, net });

  const [oct] = buildMonthFacts({
    months: ["2026-10"],
    spending: [
      row("food", -1000, "recurring"),
      row("food", 200),
      row("fun", -500, "installments"),
      row("taxes", -9999),
      row("orphan", -100),
      row(null, -300),
      row("deleted", -50),
      row("fun", -1, "other", "2026-09"),
    ],
    income: new Map([["2026-10", 5000]]),
    invested: new Map([["2026-10", 700]]),
    categories,
    groupIds: new Set(["home"]),
  });

  it("spends on the budget's basis: refunds lower it, excluded categories stay out", () => {
    expect(oct!.spent).toBe(1000 - 200 + 500 + 100 + 300 + 50);
    expect(oct!.income).toBe(5000);
    expect(oct!.invested).toBe(700);
  });

  it("splits spending by group with no double counting", () => {
    expect(oct!.byGroup.get("home")).toBe(800);
    expect(oct!.byGroup.get(UNGROUPED)).toBe(600);
    expect(oct!.byGroup.get(UNCATEGORIZED)).toBe(350);
    expect([...oct!.byGroup.values()].reduce((a, b) => a + b, 0)).toBe(oct!.spent);
  });

  it("splits spending by kind, adding up to the total", () => {
    expect(oct!.composition).toEqual({ installments: 500, recurring: 1000, other: -200 + 100 + 300 + 50 });
  });
});

describe("summaries", () => {
  const facts = buildMonthFacts({
    months: ["2026-09", "2026-10"],
    spending: [
      { month: "2026-09", categoryId: null, kind: "other", net: -9000 },
      { month: "2026-10", categoryId: null, kind: "other", net: -1000 },
    ],
    income: new Map([
      ["2026-09", 8000],
      ["2026-10", 2000],
    ]),
    invested: new Map(),
    categories: [],
    groupIds: new Set(),
  });

  it("takes the savings rate from the cumulative result, not the mean of the monthly rates", () => {
    const s = summarize(facts);
    expect(s.result).toBe(0);
    // Monthly rates are −12.5% and 50%: their mean would be 18.75%.
    expect(s.savingsRate).toBe(0);
  });

  it("has no savings rate without income", () => {
    expect(summarize([]).savingsRate).toBeNull();
  });

  it("runs the cumulative result", () => {
    expect(resultSeries(facts).map((p) => p.cumulative)).toEqual([-1000, 0]);
  });

  it("gives the change in cents and percent", () => {
    expect(delta(1200, 1000)).toEqual({ amount: 200, pct: 20 });
    expect(delta(100, 0)).toEqual({ amount: 100, pct: null });
  });
});

describe("groupDrivers", () => {
  it("ranks the groups by how much they moved, leaving uncategorized out", () => {
    const now = new Map([["a", 1000], ["b", 500], [UNCATEGORIZED, 9000]]);
    const before = new Map([["a", 1100], ["b", 200], ["c", 50]]);
    expect(groupDrivers(now, before, 2).map((d) => [d.key, d.change.amount])).toEqual([
      ["b", 300],
      ["a", -100],
    ]);
  });
});
