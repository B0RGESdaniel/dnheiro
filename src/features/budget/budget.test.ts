import { describe, expect, it } from "vitest";
import {
  budgetPlan,
  median,
  MODELS,
  realityModel,
  resolveBudget,
  shareBpOf,
  shareOf,
  type BudgetLine,
  type ShareLine,
} from "./budget";

const line = (overrides: Partial<BudgetLine>): BudgetLine => ({
  id: crypto.randomUUID(),
  month: null,
  kind: "cap",
  categoryId: "food",
  amount: 0,
  ...overrides,
});
const share = (overrides: Partial<ShareLine>): ShareLine => ({
  id: crypto.randomUUID(),
  month: null,
  group: "save",
  shareBp: 0,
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
  const shares = [share({ group: "save", shareBp: 1500 }), share({ month: "2026-12", group: "save", shareBp: 0 })];

  it("uses the defaults in a month without adjustments", () => {
    const budget = resolveBudget(lines, shares, "2026-11");
    expect(budget.income).toEqual({ amount: 435000, source: "default", defaultAmount: null });
    expect([...budget.caps.keys()]).toEqual(["food", "gifts"]);
    expect(budget.shares.get("save")).toEqual({ amount: 1500, source: "default", defaultAmount: null });
  });

  it("lets a month override a default, add a cap of its own, or set a share to zero", () => {
    const budget = resolveBudget(lines, shares, "2026-12");
    expect(budget.caps.get("gifts")).toEqual({ amount: 80000, source: "month", defaultAmount: 20000 });
    expect(budget.caps.get("travel")).toEqual({ amount: 50000, source: "month", defaultAmount: null });
    expect(budget.caps.get("food")?.source).toBe("default");
    expect(budget.shares.get("save")).toEqual({ amount: 0, source: "month", defaultAmount: 1500 });
  });

  it("is empty without lines", () => {
    expect(resolveBudget([], [], "2026-11")).toEqual({ income: null, caps: new Map(), shares: new Map() });
  });
});

describe("budgetPlan", () => {
  const balanced = MODELS[0]!.shares;
  const budget = resolveBudget(
    [
      line({ kind: "income", categoryId: null, amount: 435000 }),
      line({ categoryId: "food", amount: 150000 }),
      line({ categoryId: "shopping", amount: 30000 }),
    ],
    Object.entries(balanced).map(([group, shareBp]) => share({ group: group as ShareLine["group"], shareBp })),
    "2026-11",
  );

  const plan = budgetPlan({
    budget,
    committed: new Map([
      ["shopping", { installments: 45000, fixed: 0 }],
      ["streaming", { installments: 0, fixed: 9000 }],
      [null, { installments: 2000, fixed: 0 }],
    ]),
    variableAverage: new Map([
      ["food", 120000],
      ["transport", 40000],
      [null, 10000],
    ]),
    rootOf: (id) => id,
  });

  it("puts every fixo and installment in Fixas, whatever the category", () => {
    expect(plan.fixedParts).toEqual({ installments: 47000, fixed: 9000 });
    expect(plan.groups.fixed).toEqual({ group: "fixed", shareBp: 3000, target: 130500, planned: 56000 });
  });

  it("leaves in Variáveis only what each cap has beyond its commitments, plus averages of uncapped ones", () => {
    expect(plan.caps).toEqual([
      { categoryId: "food", cap: 150000, committed: 0, variable: 150000, nested: false, childCaps: 0 },
      { categoryId: "shopping", cap: 30000, committed: 45000, variable: 0, nested: false, childCaps: 0 },
    ]);
    // Capped food's average is ignored: its cap stands for it.
    expect(plan.uncappedVariable).toBe(50000);
    expect(plan.groups.variable.planned).toBe(200000);
    expect(plan.groups.variable.target).toBe(195750);
  });

  it("takes the target share for Guardar and Investir, and frees what's left", () => {
    expect(plan.groups.save.planned).toBe(65250);
    expect(plan.groups.invest.planned).toBe(43500);
    expect(plan.shareTotal).toBe(10000);
    expect(plan.free).toBe(435000 - 56000 - 200000 - 65250 - 43500);
  });

  it("works without income or shares (everything planned, nothing targeted)", () => {
    const empty = budgetPlan({
      budget: resolveBudget([], [], "2026-11"),
      committed: new Map([["rent", { installments: 0, fixed: 1000 }]]),
      variableAverage: new Map(),
      rootOf: (id) => id,
    });
    expect(empty.groups.fixed).toEqual({ group: "fixed", shareBp: null, target: null, planned: 1000 });
    expect(empty.groups.save.planned).toBe(0);
    expect(empty.shareTotal).toBe(0);
    expect(empty.free).toBe(-1000);
  });
});

describe("budgetPlan with subcategories", () => {
  // Transporte (transport) → Uber/99 (ride), Combustível (fuel).
  const parents = new Map([
    ["ride", "transport"],
    ["fuel", "transport"],
  ]);
  const rootOf = (id: string | null) => (id === null ? null : (parents.get(id) ?? id));
  const plan = (caps: [string, number][]) =>
    budgetPlan({
      budget: resolveBudget(
        caps.map(([categoryId, amount]) => line({ categoryId, amount })),
        [],
        "2026-11",
      ),
      committed: new Map([["ride", { installments: 10000, fixed: 0 }]]),
      variableAverage: new Map([
        ["transport", 15000],
        ["ride", 50000],
        ["fuel", 25000],
      ]),
      rootOf,
    });

  it("counts the parent's cap once, covering the whole family, with the children's caps inside it", () => {
    const p = plan([
      ["transport", 90000],
      ["ride", 50000],
      ["fuel", 25000],
    ]);
    expect(p.caps.find((c) => c.categoryId === "transport")).toMatchObject({ committed: 10000, variable: 80000, nested: false, childCaps: 75000 });
    expect(p.caps.find((c) => c.categoryId === "ride")).toMatchObject({ committed: 10000, variable: 40000, nested: true });
    expect(p.uncappedVariable).toBe(0);
    expect(p.groups.variable.planned).toBe(80000);
  });

  it("without a parent cap, counts each child's cap and the rest of the family by its average", () => {
    const p = plan([["ride", 50000]]);
    expect(p.caps).toEqual([{ categoryId: "ride", cap: 50000, committed: 10000, variable: 40000, nested: false, childCaps: 0 }]);
    expect(p.uncappedVariable).toBe(15000 + 25000);
    expect(p.groups.variable.planned).toBe(40000 + 40000);
  });
});

describe("shares", () => {
  it("converts between cents and basis points of the income", () => {
    expect(shareOf(435000, 1500)).toBe(65250);
    expect(shareBpOf(435000, 65250)).toBe(1500);
    expect(shareBpOf(0, 1000)).toBe(0);
  });

  it("models the real split, leftover counted as saved", () => {
    expect(realityModel({ income: 1305000, fixed: 414000, variable: 860000 }).shares).toEqual({
      fixed: 3200,
      variable: 6600,
      save: 200,
      invest: 0,
    });
    expect(realityModel({ income: 100000, fixed: 50000, variable: 80000 }).shares.save).toBe(0);
  });

  it("ships models that add up to 100%", () => {
    for (const model of MODELS) expect(Object.values(model.shares).reduce((a, b) => a + b, 0)).toBe(10000);
  });
});

describe("median", () => {
  it.each([
    [[], null],
    [[500], 500],
    [[900, 100, 500], 500],
    [[100, 200, 301, 400], 251],
  ])("median of %j is %j", (values, expected) => {
    expect(median(values)).toBe(expected);
  });
});
