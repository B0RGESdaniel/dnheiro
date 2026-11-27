import type { SpendingGroup } from "./budget";

/** What the month really took of each group that can be measured (positive cents). */
export type GroupActual = { fixed: number; essential: number; lifestyle: number };

/**
 * The month's real spending by group: Fixos are the recurring occurrences posted, the spending
 * groups each category's own non-recurring net (installments included, refunds taking it down),
 * in the category's own group, so a subcategory counts once, where it belongs. A category whose
 * net is an inflow is on the income side this month and doesn't count.
 */
export function actualByGroup(input: {
  fixedPosted: number;
  /** Non-recurring net of each category in the month (signed cents). */
  nets: ReadonlyMap<string, number>;
  groupOf: (id: string | null) => SpendingGroup;
}): GroupActual {
  const actual: GroupActual = { fixed: input.fixedPosted, essential: 0, lifestyle: 0 };
  for (const [id, net] of input.nets) if (net < 0) actual[input.groupOf(id)] -= net;
  return actual;
}

export type BudgetRow<Cap> = {
  categoryId: string;
  name: string;
  color: string;
  /** Spent in the month: against the cap when there is one (positive cents). */
  actual: number;
  cap: Cap | null;
  /** Recent monthly average, for categories without a cap. */
  average: number;
};

/**
 * Each spending group's categories for the month: every capped one (spent or not), then the
 * ones without a cap that had spending, biggest first.
 */
export function rowsByGroup<
  Cap extends { categoryId: string; name: string; color: string; group: SpendingGroup; progress: { actual: number } },
>(input: {
  caps: readonly Cap[];
  uncapped: readonly { id: string; name: string; color: string; group: SpendingGroup; average: number }[];
  nets: ReadonlyMap<string, number>;
}): Record<SpendingGroup, BudgetRow<Cap>[]> {
  const rows: Record<SpendingGroup, BudgetRow<Cap>[]> = { essential: [], lifestyle: [] };
  for (const cap of input.caps) {
    rows[cap.group].push({ categoryId: cap.categoryId, name: cap.name, color: cap.color, actual: cap.progress.actual, cap, average: 0 });
  }
  const loose: Record<SpendingGroup, BudgetRow<Cap>[]> = { essential: [], lifestyle: [] };
  for (const c of input.uncapped) {
    const spent = -(input.nets.get(c.id) ?? 0);
    if (spent > 0) loose[c.group].push({ categoryId: c.id, name: c.name, color: c.color, actual: spent, cap: null, average: c.average });
  }
  for (const group of ["essential", "lifestyle"] as const) rows[group].push(...loose[group].sort((a, b) => b.actual - a.actual));
  return rows;
}
