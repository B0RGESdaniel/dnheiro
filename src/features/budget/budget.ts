import type { YearMonth } from "@/lib/dates";

/**
 * A stored budget of a category, or a group's unassigned budget (`ownerId` is the category's or the
 * group's id): `month` null is the default, a month's line overrides it for that month.
 */
export type BudgetLine = {
  id: string;
  month: YearMonth | null;
  ownerId: string;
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

/** The budgets in force in `month`, by owner id: the month's line if there is one, else the default. */
export function resolveCaps(lines: readonly BudgetLine[], month: YearMonth): Map<string, BudgetValue> {
  const defaults = new Map<string, BudgetLine>();
  const overrides = new Map<string, BudgetLine>();
  for (const line of lines) {
    if (line.month === null) defaults.set(line.ownerId, line);
    else if (line.month === month) overrides.set(line.ownerId, line);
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
