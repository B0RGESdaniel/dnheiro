import type { YearMonth } from "@/lib/dates";

/** A stored cap: `month` null is the default, a month's line overrides it for that month. */
export type BudgetLine = {
  id: string;
  month: YearMonth | null;
  categoryId: string;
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

/** The caps in force in `month`, by category id: the month's line if there is one, else the default. */
export function resolveCaps(lines: readonly BudgetLine[], month: YearMonth): Map<string, BudgetValue> {
  const defaults = new Map<string, BudgetLine>();
  const overrides = new Map<string, BudgetLine>();
  for (const line of lines) {
    if (line.month === null) defaults.set(line.categoryId, line);
    else if (line.month === month) overrides.set(line.categoryId, line);
  }
  const resolved = new Map<string, BudgetValue>();
  for (const id of new Set([...defaults.keys(), ...overrides.keys()])) {
    const base = defaults.get(id);
    const own = overrides.get(id);
    resolved.set(id, {
      amount: (own ?? base)!.amount,
      source: own ? "month" : "default",
      defaultAmount: own && base ? base.amount : null,
    });
  }
  return resolved;
}
