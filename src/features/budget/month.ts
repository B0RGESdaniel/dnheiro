import { shiftYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";
import { resolveCaps, type BudgetLine, type BudgetValue } from "./budget";

export type BudgetCategory = { id: string; name: string; color: string; groupId: string | null; excluded: boolean };
export type BudgetGroup = { id: string; name: string; position: number };

export type CategoryMonth = {
  id: string;
  name: string;
  color: string;
  groupId: string | null;
  /** The month's net (signed cents, the owner's part). */
  net: number;
  /** What the net spent (positive cents), 0 when the net is an inflow. */
  spent: number;
  /** What the net brought in (positive cents), 0 when the net is spending. */
  income: number;
  budget: BudgetValue | null;
  /** Budget − spent; null without a budget. */
  left: number | null;
};

export type GroupMonth = {
  id: string;
  name: string;
  categories: CategoryMonth[];
  /** The group's own budget, on top of its categories' budgets. */
  unassigned: BudgetValue | null;
  spent: number;
  /** Its categories' budgets + the unassigned one; null when none is set. */
  budget: number | null;
  left: number | null;
};

export type BudgetMonth = {
  groups: GroupMonth[];
  /** Regular categories outside any group. */
  ungrouped: CategoryMonth[];
  /** Out of spending, income and the budget; shown apart. */
  excluded: CategoryMonth[];
  /** Money without a category: its outflows are spending and its inflows income (they mean nothing together). */
  uncategorized: { spent: number; income: number };
  /** Spent = negative nets + uncategorized outflows; income = positive nets + uncategorized inflows. */
  totals: { spent: number; income: number; budget: number; left: number };
};

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");

/**
 * The month by category and group: each regular category's net is spending (negative) or income
 * (positive), never both; a group adds up its categories and its unassigned budget; the month's
 * budget is the sum over groups and ungrouped categories. Every month starts from zero.
 */
export function budgetMonth(input: {
  categories: readonly BudgetCategory[];
  groups: readonly BudgetGroup[];
  nets: ReadonlyMap<string, number>;
  uncategorized: { inflow: number; outflow: number };
  categoryLines: readonly BudgetLine[];
  groupLines: readonly BudgetLine[];
  month: YearMonth;
}): BudgetMonth {
  const categoryBudgets = resolveCaps(input.categoryLines, input.month);
  const groupBudgets = resolveCaps(input.groupLines, input.month);
  const groupIds = new Set(input.groups.map((g) => g.id));

  const rows = [...input.categories].sort(byName).map((c): { row: CategoryMonth; excluded: boolean } => {
    const net = input.nets.get(c.id) ?? 0;
    const spent = Math.max(0, -net);
    const budget = c.excluded ? null : (categoryBudgets.get(c.id) ?? null);
    const row: CategoryMonth = {
      id: c.id,
      name: c.name,
      color: c.color,
      // A group that no longer exists reads as no group.
      groupId: c.groupId && groupIds.has(c.groupId) ? c.groupId : null,
      net,
      spent,
      income: Math.max(0, net),
      budget,
      left: budget ? budget.amount - spent : null,
    };
    return { row, excluded: c.excluded };
  });
  const regular = rows.filter((r) => !r.excluded).map((r) => r.row);

  const groups = [...input.groups]
    .sort((a, b) => a.position - b.position || byName(a, b))
    .map((g): GroupMonth => {
      const categories = regular.filter((c) => c.groupId === g.id);
      const unassigned = groupBudgets.get(g.id) ?? null;
      const budgets = [...categories.map((c) => c.budget), unassigned].filter((b): b is BudgetValue => b !== null);
      const spent = categories.reduce((sum, c) => sum + c.spent, 0);
      const budget = budgets.length > 0 ? budgets.reduce((sum, b) => sum + b.amount, 0) : null;
      return { id: g.id, name: g.name, categories, unassigned, spent, budget, left: budget === null ? null : budget - spent };
    });
  const ungrouped = regular.filter((c) => c.groupId === null);

  const uncategorized = { spent: Math.max(0, -input.uncategorized.outflow), income: Math.max(0, input.uncategorized.inflow) };
  const spent = regular.reduce((sum, c) => sum + c.spent, 0) + uncategorized.spent;
  const income = regular.reduce((sum, c) => sum + c.income, 0) + uncategorized.income;
  const budget = groups.reduce((sum, g) => sum + (g.budget ?? 0), 0) + ungrouped.reduce((sum, c) => sum + (c.budget?.amount ?? 0), 0);

  return {
    groups,
    ungrouped,
    excluded: rows.filter((r) => r.excluded).map((r) => r.row),
    uncategorized,
    totals: { spent, income, budget, left: budget - spent },
  };
}

/**
 * Spending accumulated day by day (positive cents, index 0 = day 1), on the same basis as the
 * month's `spent`: categories whose month net is spending count with their refunds, the others not
 * at all; uncategorized money counts by its outflows. The last day equals `spent`.
 */
export function dailySpent(
  rows: readonly { date: IsoDate; categoryId: string | null; net: number; outflow: number }[],
  nets: ReadonlyMap<string, number>,
  days: number,
): number[] {
  const byDay = new Array<number>(days).fill(0);
  for (const r of rows) {
    const day = Number(r.date.slice(8, 10)) - 1;
    if (day < 0 || day >= days) continue;
    if (r.categoryId === null) byDay[day]! -= r.outflow;
    else if ((nets.get(r.categoryId) ?? 0) < 0) byDay[day]! -= r.net;
  }
  let total = 0;
  return byDay.map((v) => (total += v));
}

/**
 * The complete months behind the averages: up to `months` before `current`, none before `since`
 * (the history before it has no categories). Null when there is none yet.
 */
export function averageWindow(current: YearMonth, since: YearMonth, months: number): { from: YearMonth; count: number } | null {
  let from = shiftYearMonth(current, -months);
  if (from < since) from = since;
  let count = 0;
  for (let m = from; m < current; m = shiftYearMonth(m, 1)) count += 1;
  return count > 0 ? { from, count } : null;
}

/** A category, or a group. */
export type BudgetItemKey = { categoryId: string } | { groupId: string };

export type HistoryPoint = { month: YearMonth; spent: number; budget: number | null };

/** One category's or group's spending and budget in each month given, in order. */
export function historyOf(months: readonly (BudgetMonth & { month: YearMonth })[], key: BudgetItemKey): HistoryPoint[] {
  return months.map((m) => {
    if ("groupId" in key) {
      const group = m.groups.find((g) => g.id === key.groupId);
      return { month: m.month, spent: group?.spent ?? 0, budget: group?.budget ?? null };
    }
    const all = [...m.groups.flatMap((g) => g.categories), ...m.ungrouped, ...m.excluded];
    const category = all.find((c) => c.id === key.categoryId);
    return { month: m.month, spent: category?.spent ?? 0, budget: category?.budget?.amount ?? null };
  });
}

/** Spending per calendar year, the latest first. */
export function yearTotals(points: readonly HistoryPoint[]): { year: string; spent: number }[] {
  const totals = new Map<string, number>();
  for (const p of points) totals.set(p.month.slice(0, 4), (totals.get(p.month.slice(0, 4)) ?? 0) + p.spent);
  return [...totals].map(([year, spent]) => ({ year, spent })).sort((a, b) => b.year.localeCompare(a.year));
}

/** Monthly average over the last `months` complete months before `current` that are in the history (null with none). */
export function averageSpent(points: readonly HistoryPoint[], current: YearMonth, months: number): number | null {
  const complete = points.filter((p) => p.month < current).slice(-months);
  return complete.length > 0 ? Math.round(complete.reduce((sum, p) => sum + p.spent, 0) / complete.length) : null;
}
