import { describe, expect, it } from "vitest";
import {
  budgetPlan,
  lowerCapSuggestion,
  median,
  MODELS,
  realityModel,
  resolveBudget,
  shareBpOf,
  shareOf,
  spendingGroupResolver,
  type BudgetLine,
  type PlanInput,
  type ShareLine,
} from "./budget";

const line = (overrides: Partial<BudgetLine>): BudgetLine => ({
  id: crypto.randomUUID(),
  month: null,
  kind: "cap",
  categoryId: "food",
  reserveId: null,
  amount: 0,
  ...overrides,
});
const share = (overrides: Partial<ShareLine>): ShareLine => ({
  id: crypto.randomUUID(),
  month: null,
  group: "reserves",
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
  const shares = [share({ group: "reserves", shareBp: 1500 }), share({ month: "2026-12", group: "reserves", shareBp: 0 })];

  it("uses the defaults in a month without adjustments", () => {
    const budget = resolveBudget(lines, shares, "2026-11");
    expect(budget.income).toEqual({ amount: 435000, source: "default", defaultAmount: null });
    expect([...budget.caps.keys()]).toEqual(["food", "gifts"]);
    expect(budget.shares.get("reserves")).toEqual({ amount: 1500, source: "default", defaultAmount: null });
  });

  it("lets a month override a default, add a cap of its own, or set a share to zero", () => {
    const budget = resolveBudget(lines, shares, "2026-12");
    expect(budget.caps.get("gifts")).toEqual({ amount: 80000, source: "month", defaultAmount: 20000 });
    expect(budget.caps.get("travel")).toEqual({ amount: 50000, source: "month", defaultAmount: null });
    expect(budget.caps.get("food")?.source).toBe("default");
    expect(budget.shares.get("reserves")).toEqual({ amount: 0, source: "month", defaultAmount: 1500 });
  });

  it("resolves each reserve's monthly line", () => {
    const budget = resolveBudget(
      [line({ kind: "reserve", categoryId: null, reserveId: "trip", amount: 30000 }), line({ month: "2026-12", kind: "reserve", categoryId: null, reserveId: "trip", amount: 0 })],
      [],
      "2026-12",
    );
    expect(budget.reserves.get("trip")).toEqual({ amount: 0, source: "month", defaultAmount: 30000 });
    expect(budget.caps.size).toBe(0);
  });

  it("is empty without lines", () => {
    expect(resolveBudget([], [], "2026-11")).toEqual({ income: null, caps: new Map(), reserves: new Map(), shares: new Map() });
  });
});

describe("spendingGroupResolver", () => {
  it("uses the category's priority, else its parent's, else Estilo de vida", () => {
    const groupOf = spendingGroupResolver([
      { id: "transport", parentId: null, budgetPriority: 3 },
      { id: "fuel", parentId: "transport", budgetPriority: null },
      { id: "ride", parentId: "transport", budgetPriority: 4 },
      { id: "fun", parentId: null, budgetPriority: null },
    ]);
    expect(["transport", "fuel", "ride", "fun", null, "unknown"].map(groupOf)).toEqual([
      "essential",
      "essential",
      "lifestyle",
      "lifestyle",
      "lifestyle",
      "lifestyle",
    ]);
  });
});

describe("budgetPlan", () => {
  const groups: Record<string, "essential" | "lifestyle"> = { food: "essential", rent: "essential", shopping: "lifestyle", fun: "lifestyle" };
  const input = (overrides: Partial<PlanInput> = {}): PlanInput => ({
    budget: resolveBudget(
      [
        line({ kind: "income", categoryId: null, amount: 435000 }),
        line({ categoryId: "food", amount: 150000 }),
        line({ categoryId: "shopping", amount: 30000 }),
        line({ kind: "reserve", categoryId: null, reserveId: "trip", amount: 40000 }),
      ],
      [share({ group: "invest", shareBp: 1000 }), share({ group: "fixed", shareBp: 3000 })],
      "2026-11",
    ),
    fixedByKind: new Map([
      ["bill", 80000],
      ["subscription", 9000],
    ]),
    installments: new Map([
      ["shopping", 45000],
      [null, 2000],
    ]),
    variableAverage: new Map([
      ["food", 120000],
      ["rent", 40000],
      ["fun", 30000],
      [null, 10000],
    ]),
    rootOf: (id) => id,
    groupOf: (id) => (id === null ? "lifestyle" : (groups[id] ?? "lifestyle")),
    reserves: [
      { id: "trip", name: "Viagem", suggested: 55000 },
      { id: "emergency", name: "Emergência", suggested: 0 },
      { id: "car", name: "Carro", suggested: 20000 },
    ],
    ...overrides,
  });
  const plan = budgetPlan(input());

  it("Fixos are only the recurring items", () => {
    expect(plan.groups.fixed).toMatchObject({ priority: 1, shareBp: 3000, target: 130500, planned: 89000 });
  });

  it("keeps installments inside their category's cap, never below them", () => {
    expect(plan.caps).toEqual([
      { categoryId: "food", group: "essential", cap: 150000, installments: 0, nested: false, childCaps: 0, counted: 150000 },
      { categoryId: "shopping", group: "lifestyle", cap: 30000, installments: 45000, nested: false, childCaps: 0, counted: 45000 },
    ]);
  });

  it("estimates uncapped categories by average plus installments, each in its group", () => {
    expect(plan.uncapped).toEqual({ essential: 40000, lifestyle: 30000 + 10000 + 2000 });
    expect(plan.groups.essential.planned).toBe(190000);
    expect(plan.groups.lifestyle.planned).toBe(45000 + 42000);
  });

  it("takes each reserve's line, or its suggestion, and Investir's share", () => {
    expect(plan.reserves.map((r) => [r.reserveId, r.amount, r.value?.source ?? null])).toEqual([
      ["trip", 40000, "default"],
      ["emergency", 0, null],
      ["car", 20000, null],
    ]);
    expect(plan.groups.reserves.planned).toBe(60000);
    expect(plan.groups.invest.planned).toBe(43500);
  });

  it("leaves the rest to assign", () => {
    expect(plan.toAssign).toBe(435000 - 89000 - 60000 - 43500 - 190000 - 87000);
    expect(plan.shareTotal).toBe(4000);
  });

  it("funds the groups in priority order when the income runs short", () => {
    const short = budgetPlan(input({ budget: { ...input().budget, income: { amount: 200000, source: "default", defaultAmount: null } } }));
    // 200000 − Fixos 89000 − Reservas 60000 − Investir 20000 (10% of 200000) leaves 31000 for Essenciais.
    expect(Object.values(short.groups).map((g) => [g.group, g.funded])).toEqual([
      ["fixed", 89000],
      ["reserves", 60000],
      ["invest", 20000],
      ["essential", 31000],
      ["lifestyle", 0],
    ]);
    expect(short.toAssign).toBeLessThan(0);
  });

  it("works without income or shares", () => {
    const empty = budgetPlan(input({ budget: resolveBudget([], [], "2026-11"), reserves: [] }));
    expect(empty.groups.fixed).toMatchObject({ shareBp: null, target: null, planned: 89000, funded: 0 });
    expect(empty.groups.invest.planned).toBe(0);
    expect(empty.toAssign).toBeLessThan(0);
  });
});

describe("budgetPlan with subcategories", () => {
  // Transporte (transport, Essenciais) → Uber/99 (ride, Estilo de vida), Combustível (fuel).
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
      fixedByKind: new Map(),
      installments: new Map([["ride", 10000]]),
      variableAverage: new Map([
        ["transport", 15000],
        ["ride", 50000],
        ["fuel", 25000],
      ]),
      rootOf,
      groupOf: (id) => (id === "ride" ? "lifestyle" : "essential"),
      reserves: [],
    });

  it("counts the parent's cap once, its subcategories' caps as pieces in their own groups", () => {
    const p = plan([
      ["transport", 90000],
      ["ride", 50000],
      ["fuel", 25000],
    ]);
    expect(p.caps.find((c) => c.categoryId === "transport")).toMatchObject({ installments: 10000, childCaps: 75000, counted: 15000, nested: false });
    expect(p.caps.find((c) => c.categoryId === "ride")).toMatchObject({ installments: 10000, counted: 50000, nested: true, group: "lifestyle" });
    expect(p.uncapped).toEqual({ essential: 0, lifestyle: 0 });
    expect(p.groups.essential.planned).toBe(15000 + 25000);
    expect(p.groups.lifestyle.planned).toBe(50000);
  });

  it("without a parent cap, counts each child's cap and the rest of the family by its average", () => {
    const p = plan([["ride", 50000]]);
    expect(p.caps).toEqual([
      { categoryId: "ride", group: "lifestyle", cap: 50000, installments: 10000, nested: false, childCaps: 0, counted: 50000 },
    ]);
    expect(p.uncapped).toEqual({ essential: 15000 + 25000, lifestyle: 0 });
  });
});

describe("shares", () => {
  it("converts between cents and basis points of the income", () => {
    expect(shareOf(435000, 1500)).toBe(65250);
    expect(shareBpOf(435000, 65250)).toBe(1500);
    expect(shareBpOf(0, 1000)).toBe(0);
  });

  it("models the real split, leftover counted as Reservas", () => {
    expect(realityModel({ income: 1305000, fixed: 414000, essential: 460000, lifestyle: 400000 }).shares).toEqual({
      fixed: 3200,
      reserves: 200,
      invest: 0,
      essential: 3500,
      lifestyle: 3100,
    });
    expect(realityModel({ income: 100000, fixed: 50000, essential: 40000, lifestyle: 40000 }).shares.reserves).toBe(0);
  });

  it("suggests a cap 15% under the average, rounded down to R$ 10", () => {
    expect(lowerCapSuggestion(19957)).toBe(16000);
    expect(lowerCapSuggestion(0)).toBeNull();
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
