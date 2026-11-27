import type { YearMonth } from "@/lib/dates";
import { sumInScope } from "@/features/categories/tree";

export type BudgetKind = "income" | "cap" | "reserve";
export type BudgetGroup = "fixed" | "reserves" | "invest" | "essential" | "lifestyle";
/** The groups that hold category caps. */
export type SpendingGroup = "essential" | "lifestyle";

/** In funding order: the income covers each group before the next. */
export const BUDGET_GROUPS: readonly BudgetGroup[] = ["fixed", "reserves", "invest", "essential", "lifestyle"];

/** 1 is funded first. Reserves and Investir share priority 2 (reserves come first when money runs short). */
export const GROUP_PRIORITY: Record<BudgetGroup, number> = { fixed: 1, reserves: 2, invest: 2, essential: 3, lifestyle: 4 };

/** A category's budget priority as stored: 3 = Essenciais, 4 = Estilo de vida. */
export type CategoryPriority = 3 | 4;

export const groupOfPriority = (priority: CategoryPriority): SpendingGroup => (priority === 3 ? "essential" : "lifestyle");

/**
 * The group a category's spending goes to: its own priority, else its parent's, else Estilo de vida.
 * Uncategorized money (null) is Estilo de vida.
 */
export function spendingGroupResolver(
  categories: readonly { id: string; parentId: string | null; budgetPriority: number | null }[],
): (id: string | null) => SpendingGroup {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return (id) => {
    const own = id === null ? undefined : byId.get(id);
    const priority = own?.budgetPriority ?? (own?.parentId ? byId.get(own.parentId)?.budgetPriority : null) ?? 4;
    return groupOfPriority(priority === 3 ? 3 : 4);
  };
}

/** A stored amount: `month` null is the default, a month's line overrides it for that month. */
export type BudgetLine = {
  id: string;
  month: YearMonth | null;
  kind: BudgetKind;
  /** Caps only. */
  categoryId: string | null;
  /** Reserve lines only. */
  reserveId: string | null;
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
  /** Monthly amount per reserve, by reserve id. */
  reserves: Map<string, BudgetValue>;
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
    (l) => (l.kind === "cap" ? `cap:${l.categoryId}` : l.kind === "reserve" ? `reserve:${l.reserveId}` : l.kind),
    (l) => l.amount,
  );
  const caps = new Map<string, BudgetValue>();
  const reserves = new Map<string, BudgetValue>();
  for (const [key, value] of amounts) {
    if (key.startsWith("cap:")) caps.set(key.slice(4), value);
    if (key.startsWith("reserve:")) reserves.set(key.slice(8), value);
  }
  return {
    income: amounts.get("income") ?? null,
    caps,
    reserves,
    shares: resolve(shares, month, (s) => s.group, (s) => s.shareBp),
  };
}

export type BudgetModel = { id: string; label: string; shares: Record<BudgetGroup, number> };

/** Ready-made splits of the income (basis points). The first one is the suggested start. */
export const MODELS: readonly BudgetModel[] = [
  { id: "balanced", label: "Equilíbrio", shares: { fixed: 3000, reserves: 1500, invest: 1000, essential: 2500, lifestyle: 2000 } },
  { id: "transition", label: "Transição", shares: { fixed: 3000, reserves: 1000, invest: 500, essential: 3000, lifestyle: 2500 } },
  { id: "classic", label: "50/30/20", shares: { fixed: 2500, reserves: 1000, invest: 1000, essential: 2500, lifestyle: 3000 } },
];

/**
 * How the income actually split over some months (totals in cents), rounded to whole percent.
 * What was left over counts as Reservas: transactions don't tell saving from investing.
 */
export function realityModel(totals: { income: number; fixed: number; essential: number; lifestyle: number }): BudgetModel {
  const pct = (cents: number) => (totals.income > 0 ? Math.round((cents / totals.income) * 100) * 100 : 0);
  const fixed = pct(totals.fixed);
  const essential = pct(totals.essential);
  const lifestyle = pct(totals.lifestyle);
  return {
    id: "reality",
    label: "Minha realidade",
    shares: { fixed, reserves: Math.max(0, 10000 - fixed - essential - lifestyle), invest: 0, essential, lifestyle },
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

/** Share below the recent average suggested as a lower cap for Estilo de vida. */
export const LOWER_CAP_SHARE = 0.85;

/** A lower cap to aim for: 15% under the recent average, rounded down to R$ 10; null without spending. */
export function lowerCapSuggestion(average: number): number | null {
  if (average <= 0) return null;
  return Math.floor((average * LOWER_CAP_SHARE) / 1000) * 1000;
}

export type PlanInput = {
  budget: ResolvedBudget;
  /** Recurring outflows of the month (posted + still expected), by recurring kind. */
  fixedByKind: ReadonlyMap<string, number>;
  /** Installments of the month (posted + still to fall), by own category; null = uncategorized. */
  installments: ReadonlyMap<string | null, number>;
  /** Average monthly variable spending (no recurring, no installments) of recent months, by own category. */
  variableAverage: ReadonlyMap<string | null, number>;
  /** A subcategory's parent; a top-level category (or null) maps to itself. */
  rootOf: (id: string | null) => string | null;
  groupOf: (id: string | null) => SpendingGroup;
  /** Active reserves, with the monthly deposit their goal needs (0 when it has no deadline). */
  reserves: readonly { id: string; name: string; suggested: number }[];
};

export type PlannedCap = {
  categoryId: string;
  group: SpendingGroup;
  cap: number;
  /** Installments of the month in the category: inside the cap. */
  installments: number;
  /** A subcategory's cap inside its parent's. */
  nested: boolean;
  /** Top-level caps: the sum of their subcategories' caps (more than `cap` is worth a warning). */
  childCaps: number;
  /**
   * What it adds to its group: a subcategory's cap by itself; a top-level one, what its subcategories'
   * caps leave of it. Never less than the installments already in it.
   */
  counted: number;
};

export type PlannedReserve = {
  reserveId: string;
  name: string;
  /** Set in the budget, else the suggestion. */
  amount: number;
  /** What the goal needs per month, counting the yield (0 without a deadline). */
  suggested: number;
  value: BudgetValue | null;
};

export type GroupPlan = {
  group: BudgetGroup;
  priority: number;
  /** Target share (basis points), null when not set. */
  shareBp: number | null;
  /** The target in cents (share × income). */
  target: number | null;
  /** What the plan takes. */
  planned: number;
  /** What the income covers of it, after the groups before it. */
  funded: number;
};

export type BudgetPlan = {
  income: number;
  groups: Record<BudgetGroup, GroupPlan>;
  fixedByKind: ReadonlyMap<string, number>;
  reserves: PlannedReserve[];
  caps: PlannedCap[];
  /** Estimated for categories without a cap: their recent variable average plus their installments. */
  uncapped: Record<SpendingGroup, number>;
  /** Sum of the target shares (basis points); anything other than 10000 is worth a warning. */
  shareTotal: number;
  /** income − every group's plan: "a atribuir"; negative means the plan doesn't fit. */
  toAssign: number;
};

/**
 * The month's plan by group, counting each real once. Fixos are the recurring items, of any category,
 * and nothing else; caps are day-to-day spending, installments of the purchase's category inside
 * them; categories without a cap are estimated by their recent average plus their installments.
 * Reservas take each reserve's line; Investir its target share.
 *
 * Caps nest: a top-level category's cap covers its subcategories, whose own caps are pieces of it,
 * each counted in its own group (Uber/99 in Estilo de vida, inside Transporte in Essenciais).
 */
export function budgetPlan({ budget, fixedByKind, installments, variableAverage, rootOf, groupOf, reserves }: PlanInput): BudgetPlan {
  const income = budget.income?.amount ?? 0;
  const inScope = (id: string) => sumInScope(installments, id, rootOf, (v) => v);

  const caps = [...budget.caps].map(([categoryId, value]): PlannedCap => {
    const root = rootOf(categoryId);
    const isChild = root !== null && root !== categoryId;
    let childCaps = 0;
    let childInstallments = 0;
    for (const [id, child] of budget.caps) {
      if (id === categoryId || rootOf(id) !== categoryId) continue;
      childCaps += child.amount;
      childInstallments += installments.get(id) ?? 0;
    }
    const own = inScope(categoryId);
    return {
      categoryId,
      group: groupOf(categoryId),
      cap: value.amount,
      installments: own,
      nested: isChild && budget.caps.has(root),
      childCaps,
      counted: isChild ? Math.max(value.amount, own) : Math.max(value.amount - childCaps, own - childInstallments, 0),
    };
  });

  const uncapped: Record<SpendingGroup, number> = { essential: 0, lifestyle: 0 };
  for (const id of new Set([...variableAverage.keys(), ...installments.keys()])) {
    const root = rootOf(id);
    if (id !== null && (budget.caps.has(id) || (root !== null && budget.caps.has(root)))) continue;
    uncapped[groupOf(id)] += (variableAverage.get(id) ?? 0) + (installments.get(id) ?? 0);
  }

  const plannedReserves = reserves.map((r): PlannedReserve => {
    const value = budget.reserves.get(r.id) ?? null;
    return { reserveId: r.id, name: r.name, amount: value?.amount ?? r.suggested, suggested: r.suggested, value };
  });

  const capped = (group: SpendingGroup) => caps.reduce((sum, c) => sum + (c.group === group ? c.counted : 0), 0);
  const investShare = budget.shares.get("invest")?.amount ?? null;
  const planned: Record<BudgetGroup, number> = {
    fixed: [...fixedByKind.values()].reduce((a, b) => a + b, 0),
    reserves: plannedReserves.reduce((sum, r) => sum + r.amount, 0),
    invest: investShare === null ? 0 : shareOf(income, investShare),
    essential: capped("essential") + uncapped.essential,
    lifestyle: capped("lifestyle") + uncapped.lifestyle,
  };

  let left = income;
  const groups = {} as Record<BudgetGroup, GroupPlan>;
  for (const group of BUDGET_GROUPS) {
    const shareBp = budget.shares.get(group)?.amount ?? null;
    const funded = Math.min(planned[group], Math.max(left, 0));
    left -= planned[group];
    groups[group] = {
      group,
      priority: GROUP_PRIORITY[group],
      shareBp,
      target: shareBp === null ? null : shareOf(income, shareBp),
      planned: planned[group],
      funded,
    };
  }

  const shareTotal = BUDGET_GROUPS.reduce((sum, g) => sum + (groups[g].shareBp ?? 0), 0);
  return { income, groups, fixedByKind, reserves: plannedReserves, caps, uncapped, shareTotal, toAssign: left };
}

/** Median of the values (cents, rounded); null when there are none. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}
