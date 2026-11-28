import type { YearMonth } from "@/lib/dates";

export type BudgetKind = "income" | "cap" | "reserve";

/** A stored amount: `month` null is the default, a month's line overrides it for that month. */
export type BudgetLine = {
  id: string;
  month: YearMonth | null;
  kind: BudgetKind;
  /** Caps only. */
  categoryId: string | null;
  /** Fund lines only. */
  reserveId: string | null;
  /** Cents. */
  amount: number;
};

export type BudgetValue = {
  /** Cents. */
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
  /** Monthly amount per fund, by fund id. */
  reserves: Map<string, BudgetValue>;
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
export function resolveBudget(lines: BudgetLine[], month: YearMonth): ResolvedBudget {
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
  };
}
