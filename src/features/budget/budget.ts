import type { YearMonth } from "@/lib/dates";
import { sumInScope } from "@/features/categories/tree";
import type { CommittedParts } from "./progress";

export type BudgetKind = "income" | "cap";
export type BudgetGroup = "fixed" | "variable" | "save" | "invest";

export const BUDGET_GROUPS: readonly BudgetGroup[] = ["fixed", "variable", "save", "invest"];

/** A stored amount: `month` null is the default, a month's line overrides it for that month. */
export type BudgetLine = {
  id: string;
  month: YearMonth | null;
  kind: BudgetKind;
  /** Caps only. */
  categoryId: string | null;
  /** Cents. */
  amount: number;
};

/** A stored group target, as a share of the income in basis points (3000 = 30%). */
export type ShareLine = { id: string; month: YearMonth | null; group: BudgetGroup; shareBp: number };

export type BudgetValue = {
  /** Cents, or basis points for group shares. */
  amount: number;
  /** Where the value comes from: the default, or an adjustment for this month. */
  source: "default" | "month";
  /** The default's amount when the month overrides it (to show what it replaces). */
  defaultAmount: number | null;
};

export type ResolvedBudget = {
  income: BudgetValue | null;
  /** By category id. */
  caps: Map<string, BudgetValue>;
  shares: Map<BudgetGroup, BudgetValue>;
};

/** For each key, the month's item if there is one, else the default. */
function resolve<T extends { month: YearMonth | null }, K>(
  items: T[],
  month: YearMonth,
  keyOf: (item: T) => K,
  amountOf: (item: T) => number,
): Map<K, BudgetValue> {
  const defaults = new Map<K, T>();
  const overrides = new Map<K, T>();
  for (const item of items) {
    if (item.month === null) defaults.set(keyOf(item), item);
    else if (item.month === month) overrides.set(keyOf(item), item);
  }
  const resolved = new Map<K, BudgetValue>();
  for (const key of new Set([...defaults.keys(), ...overrides.keys()])) {
    const base = defaults.get(key);
    const own = overrides.get(key);
    resolved.set(key, {
      amount: amountOf((own ?? base)!),
      source: own ? "month" : "default",
      defaultAmount: own && base ? amountOf(base) : null,
    });
  }
  return resolved;
}

/** The values in force in `month`. */
export function resolveBudget(lines: BudgetLine[], shares: ShareLine[], month: YearMonth): ResolvedBudget {
  const amounts = resolve(
    lines,
    month,
    (l) => (l.kind === "cap" ? `cap:${l.categoryId}` : l.kind),
    (l) => l.amount,
  );
  const caps = new Map<string, BudgetValue>();
  for (const [key, value] of amounts) if (key.startsWith("cap:")) caps.set(key.slice(4), value);
  return {
    income: amounts.get("income") ?? null,
    caps,
    shares: resolve(shares, month, (s) => s.group, (s) => s.shareBp),
  };
}

export type BudgetModel = { id: string; label: string; shares: Record<BudgetGroup, number> };

/** Ready-made splits of the income (basis points). The first one is the suggested start. */
export const MODELS: readonly BudgetModel[] = [
  { id: "balanced", label: "Equilíbrio", shares: { fixed: 3000, variable: 4500, save: 1500, invest: 1000 } },
  { id: "transition", label: "Transição", shares: { fixed: 3500, variable: 5000, save: 1000, invest: 500 } },
  { id: "classic", label: "Clássico", shares: { fixed: 5000, variable: 3000, save: 1000, invest: 1000 } },
];

/**
 * How the income actually split over some months (totals in cents), rounded to whole percent.
 * What was left over counts as saved: transactions don't tell saving from investing.
 */
export function realityModel(totals: { income: number; fixed: number; variable: number }): BudgetModel {
  const pct = (cents: number) => (totals.income > 0 ? Math.round((cents / totals.income) * 100) * 100 : 0);
  const fixed = pct(totals.fixed);
  const variable = pct(totals.variable);
  return {
    id: "reality",
    label: "Minha realidade",
    shares: { fixed, variable, save: Math.max(0, 10000 - fixed - variable), invest: 0 },
  };
}

/** `share` basis points of `income` cents, in cents. */
export function shareOf(income: number, shareBp: number): number {
  return Math.round((income * shareBp) / 10000);
}

/** Cents as basis points of `income` (0 when there's no income). */
export function shareBpOf(income: number, cents: number): number {
  return income > 0 ? Math.round((cents / income) * 10000) : 0;
}

export type PlanInput = {
  budget: ResolvedBudget;
  /** Fixed expenses and installments of the month (posted + still to fall), by own category; null = uncategorized. */
  committed: ReadonlyMap<string | null, CommittedParts>;
  /** Average monthly variable spending (no fixos, no installments) of recent months, by own category. */
  variableAverage: ReadonlyMap<string | null, number>;
  /** A subcategory's parent; a top-level category (or null) maps to itself. */
  rootOf: (id: string | null) => string | null;
};

export type PlannedCap = {
  categoryId: string;
  cap: number;
  /** Fixos and installments of the month in the category: counted in Fixas, inside the cap. */
  committed: number;
  /** What the cap leaves for day-to-day spending: cap − committed, never below zero. */
  variable: number;
  /** A subcategory's cap inside its parent's: a piece of that one, not counted again. */
  nested: boolean;
  /** Top-level caps: the sum of their subcategories' caps (more than `cap` is worth a warning). */
  childCaps: number;
};

export type GroupPlan = {
  group: BudgetGroup;
  /** Target share (basis points), null when not set. */
  shareBp: number | null;
  /** The target in cents (share × income). */
  target: number | null;
  /** What the plan takes. */
  planned: number;
};

export type BudgetPlan = {
  income: number;
  groups: Record<BudgetGroup, GroupPlan>;
  fixedParts: CommittedParts;
  caps: PlannedCap[];
  /** Variable spending estimated for categories without a cap (their recent average). */
  uncappedVariable: number;
  /** Sum of the target shares (basis points); anything other than 10000 is worth a warning. */
  shareTotal: number;
  /** income − every group's plan; negative means the plan doesn't fit. */
  free: number;
};

/**
 * The month's plan by group, counting each real once: fixos and installments go to Fixas
 * (also when their category has a cap, which then leaves only the rest for day-to-day spending);
 * categories without a cap are estimated by their recent variable average; Guardar and Investir
 * take their target share.
 *
 * Caps nest: a top-level category's cap covers its subcategories, whose own caps are pieces of
 * it (counted once, through the parent). Without a cap on the parent, each capped subcategory
 * counts by its cap and the rest of the family by its average.
 */
export function budgetPlan({ budget, committed, variableAverage, rootOf }: PlanInput): BudgetPlan {
  const income = budget.income?.amount ?? 0;

  const fixedParts: CommittedParts = { installments: 0, fixed: 0 };
  for (const parts of committed.values()) {
    fixedParts.installments += parts.installments;
    fixedParts.fixed += parts.fixed;
  }

  const caps = [...budget.caps].map(([categoryId, value]): PlannedCap => {
    const root = rootOf(categoryId);
    const inCategory = sumInScope(committed, categoryId, rootOf, (p) => p.installments + p.fixed);
    let childCaps = 0;
    for (const [id, child] of budget.caps) if (id !== categoryId && rootOf(id) === categoryId) childCaps += child.amount;
    return {
      categoryId,
      cap: value.amount,
      committed: inCategory,
      variable: Math.max(0, value.amount - inCategory),
      nested: root !== categoryId && root !== null && budget.caps.has(root),
      childCaps,
    };
  });
  let uncappedVariable = 0;
  for (const [categoryId, average] of variableAverage) {
    const root = rootOf(categoryId);
    const covered = categoryId !== null && (budget.caps.has(categoryId) || (root !== null && budget.caps.has(root)));
    if (!covered) uncappedVariable += average;
  }

  const group = (name: BudgetGroup, planned: number | null): GroupPlan => {
    const shareBp = budget.shares.get(name)?.amount ?? null;
    const target = shareBp === null ? null : shareOf(income, shareBp);
    return { group: name, shareBp, target, planned: planned ?? target ?? 0 };
  };
  const groups: Record<BudgetGroup, GroupPlan> = {
    fixed: group("fixed", fixedParts.installments + fixedParts.fixed),
    variable: group("variable", caps.reduce((sum, c) => sum + (c.nested ? 0 : c.variable), 0) + uncappedVariable),
    save: group("save", null),
    invest: group("invest", null),
  };

  const shareTotal = BUDGET_GROUPS.reduce((sum, g) => sum + (groups[g].shareBp ?? 0), 0);
  const free = income - BUDGET_GROUPS.reduce((sum, g) => sum + groups[g].planned, 0);
  return { income, groups, fixedParts, caps, uncappedVariable, shareTotal, free };
}

/** Median of the values (cents, rounded); null when there are none. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}
