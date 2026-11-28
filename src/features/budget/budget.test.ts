import { describe, expect, it } from "vitest";
import { resolveBudget, type BudgetLine } from "./budget";

const line = (overrides: Partial<BudgetLine>): BudgetLine => ({
  id: crypto.randomUUID(),
  month: null,
  kind: "cap",
  categoryId: "food",
  reserveId: null,
  amount: 0,
  ...overrides,
});

describe("resolveBudget", () => {
  const lines = [
    line({ kind: "income", categoryId: null, amount: 435000 }),
    line({ categoryId: "food", amount: 150000 }),
    line({ categoryId: "gifts", amount: 20000 }),
    line({ month: "2026-12", categoryId: "gifts", amount: 80000 }),
    line({ month: "2026-12", categoryId: "travel", amount: 50000 }),
  ];

  it("uses the defaults in a month without adjustments", () => {
    const budget = resolveBudget(lines, "2026-11");
    expect(budget.income).toEqual({ amount: 435000, source: "default", defaultAmount: null });
    expect([...budget.caps.keys()]).toEqual(["food", "gifts"]);
  });

  it("lets a month override a default or add a cap of its own", () => {
    const budget = resolveBudget(lines, "2026-12");
    expect(budget.caps.get("gifts")).toEqual({ amount: 80000, source: "month", defaultAmount: 20000 });
    expect(budget.caps.get("travel")).toEqual({ amount: 50000, source: "month", defaultAmount: null });
    expect(budget.caps.get("food")?.source).toBe("default");
  });

  it("resolves each fund's monthly line", () => {
    const budget = resolveBudget(
      [line({ kind: "reserve", categoryId: null, reserveId: "trip", amount: 30000 }), line({ month: "2026-12", kind: "reserve", categoryId: null, reserveId: "trip", amount: 0 })],
      "2026-12",
    );
    expect(budget.reserves.get("trip")).toEqual({ amount: 0, source: "month", defaultAmount: 30000 });
    expect(budget.caps.size).toBe(0);
  });

  it("is empty without lines", () => {
    expect(resolveBudget([], "2026-11")).toEqual({ income: null, caps: new Map(), reserves: new Map() });
  });
});
