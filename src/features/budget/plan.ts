import { expectedDate, periodOf, type Direction, type Period, type Schedule } from "@/features/recurring/schedule";
import { shiftYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";

/** One fixed item of the month (recurring, installment, planned expense), positive cents. */
export type FixedItem = { expected: number; actual: number };

export type MonthPlan = {
  /** Brought from the month before (negative when it ended short). */
  carry: number;
  /** What came in, plus the paychecks still expected (see `monthIncome`). */
  income: number;
  /** Fixed items, each at the larger of what was expected and what was charged. */
  fixed: number;
  /** What goes to the funds: each at the larger of what it asks and what was deposited (only deposited once the month is over). */
  save: number;
  /** Carry + income − fixed − save: what the month has for day-to-day spending. */
  free: number;
  /** Day-to-day spending so far (positive cents). */
  spent: number;
  /** Free − spent; negative when past it. */
  left: number;
};

/**
 * The month's plan: what came from the month before plus the income pays the fixed items first (reserved from day one, charged or not),
 * then the funds; what is left is free, and day-to-day spending takes from it. A fixed item
 * charged above its estimate counts at the charge, never twice.
 */
export function monthPlan(input: { carry: number; income: number; fixed: readonly FixedItem[]; save: number; spent: number }): MonthPlan {
  const fixed = input.fixed.reduce((sum, item) => sum + Math.max(item.expected, item.actual), 0);
  const free = input.carry + input.income - fixed - input.save;
  return { carry: input.carry, income: input.income, fixed, save: input.save, free, spent: input.spent, left: free - input.spent };
}

export type RecurringInMonth = {
  id: string;
  name: string;
  /** When it is expected in the month; null when it isn't expected but was charged anyway. */
  date: IsoDate | null;
  /** The sum of its charges when the month expects it (0 otherwise), positive cents. */
  expected: number;
  /** Charged in the month (positive cents). */
  actual: number;
};

type RecurringSource = Pick<Schedule, "cadence" | "day" | "month" | "startDate" | "endedAt"> & {
  id: string;
  name: string;
  direction: Direction;
  expectedAmount: number;
  occurrences: readonly { date: IsoDate; amount: number }[];
};

/**
 * The month's recurring outflows: the ones it expects (active, period not skipped) and the
 * ones charged in it, each with what was expected and what was charged. Sorted by date.
 */
export function recurringInMonth(
  items: readonly RecurringSource[],
  skipped: ReadonlyMap<string, readonly Period[]>,
  month: YearMonth,
): RecurringInMonth[] {
  const rows: RecurringInMonth[] = [];
  for (const item of items) {
    if (item.direction !== "out") continue;
    const period = periodOf(item.cadence, `${month}-01`);
    const due = expectedDate(item, period);
    const expectedHere =
      due.slice(0, 7) === month &&
      due >= item.startDate &&
      !(item.endedAt && due > item.endedAt) &&
      !(skipped.get(item.id) ?? []).includes(period);
    const actual = -item.occurrences.filter((o) => o.date.slice(0, 7) === month).reduce((sum, o) => sum + o.amount, 0);
    if (!expectedHere && actual <= 0) continue;
    rows.push({ id: item.id, name: item.name, date: expectedHere ? due : null, expected: expectedHere ? item.expectedAmount : 0, actual: Math.max(0, actual) });
  }
  return rows.sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9") || a.name.localeCompare(b.name));
}

/**
 * Splits the month's day-to-day nets: a category whose net is an inflow is on the income side
 * (salary, a refund larger than the spending), one whose net is an outflow is spending.
 * Uncategorized money goes by its own inflows and outflows, which mean nothing together.
 */
export function splitNets(input: {
  nets: ReadonlyMap<string, number>;
  uncategorized: { inflow: number; outflow: number };
}): { received: number; spent: number } {
  let received = input.uncategorized.inflow;
  let spent = -input.uncategorized.outflow;
  for (const net of input.nets.values()) {
    if (net > 0) received += net;
    else spent -= net;
  }
  return { received, spent };
}

export type CapRow = {
  categoryId: string;
  parentId: string | null;
  name: string;
  color: string;
  /** Day-to-day spending of the category (with its subcategories when top-level), positive cents. */
  spent: number;
  cap: number | null;
};

/**
 * Day-to-day spending of each category (positive cents), a top-level one with its subcategories.
 * A category whose net is an inflow spent nothing.
 */
export function categorySpending(
  categories: readonly { id: string; parentId: string | null }[],
  nets: ReadonlyMap<string, number>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of categories) {
    let net = nets.get(c.id) ?? 0;
    if (c.parentId === null) for (const k of categories) if (k.parentId === c.id) net += nets.get(k.id) ?? 0;
    out.set(c.id, Math.max(0, -net));
  }
  return out;
}

/**
 * The Livre list: top-level categories that spent or have a cap, biggest spending first, each
 * followed by its subcategories that have a cap of their own.
 */
export function capRows(input: {
  categories: readonly { id: string; name: string; color: string; parentId: string | null }[];
  nets: ReadonlyMap<string, number>;
  caps: ReadonlyMap<string, number>;
}): CapRow[] {
  const spending = categorySpending(input.categories, input.nets);
  const row = (c: (typeof input.categories)[number]): CapRow => ({
    categoryId: c.id,
    parentId: c.parentId,
    name: c.name,
    color: c.color,
    spent: spending.get(c.id) ?? 0,
    cap: input.caps.get(c.id) ?? null,
  });
  const tops = input.categories
    .filter((c) => c.parentId === null)
    .map(row)
    .filter((r) => r.spent > 0 || r.cap !== null)
    .sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
  return tops.flatMap((top) => [
    top,
    ...input.categories
      .filter((c) => c.parentId === top.categoryId && input.caps.has(c.id))
      .map(row)
      .sort((a, b) => b.spent - a.spent),
  ]);
}

export type InstallmentsInMonth = {
  /** Positive cents. */
  amount: number;
  count: number;
  /** Purchases whose last installment is in the month: from the next one on, that money is free. */
  ending: { description: string; amount: number }[];
};

/** The installments still to come that count in `month` (purchase date + n − 1 months). */
export function installmentsInMonth(
  plans: readonly { description: string; amount: number; upcoming: readonly { date: IsoDate }[] }[],
  month: YearMonth,
): InstallmentsInMonth {
  const out: InstallmentsInMonth = { amount: 0, count: 0, ending: [] };
  for (const plan of plans) {
    if (!plan.upcoming.some((u) => u.date.slice(0, 7) === month)) continue;
    out.amount += plan.amount;
    out.count += 1;
    if (plan.upcoming.at(-1)!.date.slice(0, 7) === month) out.ending.push({ description: plan.description, amount: plan.amount });
  }
  out.ending.sort((a, b) => b.amount - a.amount);
  return out;
}

/**
 * Day-to-day spending accumulated day by day (positive cents, index 0 = day 1), on the same basis
 * as the month's `spent`: categories whose month net is spending count with their refunds, the
 * others not at all; uncategorized money counts by its outflows. The last day equals `spent`.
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
 * The complete months behind the day-to-day averages: up to `months` before `current`, none
 * before `since` (the history before it has no categories). Empty when there is none yet.
 */
export function averageWindow(current: YearMonth, since: YearMonth, months: number): { from: YearMonth; count: number } | null {
  let from = shiftYearMonth(current, -months);
  if (from < since) from = since;
  let count = 0;
  for (let m = from; m < current; m = shiftYearMonth(m, 1)) count += 1;
  return count > 0 ? { from, count } : null;
}
