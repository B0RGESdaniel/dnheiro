import { describe, expect, it } from "vitest";
import { resolveCaps, type BudgetLine } from "./budget";

const line = (overrides: Partial<BudgetLine>): BudgetLine => ({
  id: crypto.randomUUID(),
  month: null,
  categoryId: "food",
  amount: 0,
  ...overrides,
});

describe("resolveCaps", () => {
  const lines = [
    line({ categoryId: "food", amount: 150000 }),
    line({ categoryId: "gifts", amount: 20000 }),
    line({ month: "2026-12", categoryId: "gifts", amount: 80000 }),
    line({ month: "2026-12", categoryId: "travel", amount: 50000 }),
  ];

  it("uses the defaults in a month without adjustments", () => {
    const caps = resolveCaps(lines, "2026-11");
    expect([...caps.keys()]).toEqual(["food", "gifts"]);
    expect(caps.get("food")).toEqual({ amount: 150000, source: "default", defaultAmount: null });
  });

  it("lets a month override a default or add a cap of its own", () => {
    const caps = resolveCaps(lines, "2026-12");
    expect(caps.get("gifts")).toEqual({ amount: 80000, source: "month", defaultAmount: 20000 });
    expect(caps.get("travel")).toEqual({ amount: 50000, source: "month", defaultAmount: null });
    expect(caps.get("food")?.source).toBe("default");
  });

  it("is empty without lines", () => {
    expect(resolveCaps([], "2026-11")).toEqual(new Map());
  });
});
