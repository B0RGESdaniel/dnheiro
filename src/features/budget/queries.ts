import "server-only";
import { and, asc, count, desc, eq, gte, lt, notExists, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { budgetLines, categories, categoryGroups, goalSpending, goals, transactions } from "@/db/schema";
import { ownAmount } from "@/features/splits/split-sql";
import { addDays, currentYearMonth, monthRange, shiftYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";
import type { BudgetLine } from "./budget";
import { averageWindow, budgetMonth, dailySpent, type BudgetCategory, type BudgetGroup, type BudgetMonth } from "./month";

/** Months behind the averages. */
const AVERAGE_MONTHS = 3;

/** Transactions before it are left without a category on purpose. */
export const CATEGORIZED_SINCE: YearMonth = "2026-09";

/** The stored budgets: the categories' and the groups' unassigned ones. */
export const listBudgetLines = cache(async (): Promise<{ categoryLines: BudgetLine[]; groupLines: BudgetLine[] }> => {
  const rows = await db
    .select({ id: budgetLines.id, month: budgetLines.month, categoryId: budgetLines.categoryId, groupId: budgetLines.groupId, amount: budgetLines.amount })
    .from(budgetLines);
  const categoryLines: BudgetLine[] = [];
  const groupLines: BudgetLine[] = [];
  for (const { categoryId, groupId, ...r } of rows) {
    if (categoryId) categoryLines.push({ ...r, ownerId: categoryId });
    else if (groupId) groupLines.push({ ...r, ownerId: groupId });
  }
  return { categoryLines, groupLines };
});

export const listBudgetCategories = cache(
  async (): Promise<BudgetCategory[]> =>
    db
      .select({ id: categories.id, name: categories.name, color: categories.color, groupId: categories.groupId, excluded: categories.excluded })
      .from(categories)
      .orderBy(asc(categories.name)),
);

export const listCategoryGroups = cache(
  async (): Promise<BudgetGroup[]> =>
    db
      .select({ id: categoryGroups.id, name: categoryGroups.name, position: categoryGroups.position })
      .from(categoryGroups)
      .orderBy(asc(categoryGroups.position), asc(categoryGroups.name)),
);

/** Transactions dated in [start, end) that aren't transfers between own accounts or bill payments. */
function movedIn(start: IsoDate, end: IsoDate) {
  return and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.isTransfer, false));
}

/**
 * Transactions dated in [start, end) that are spending or income: everything but transfers
 * between own accounts, bill payments and spending paid by a goal. Excluded categories are left
 * out by the callers, which still show them apart.
 */
export function spendingIn(start: IsoDate, end: IsoDate) {
  return and(
    movedIn(start, end),
    notExists(db.select({ one: sql`1` }).from(goalSpending).where(eq(goalSpending.transactionId, transactions.id))),
  );
}

/** The month's money by category (signed cents, the owner's part), and the uncategorized inflows and outflows. */
const monthNets = cache(async (month: YearMonth) => {
  const { start, end } = monthRange(month);
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      net: sql<string>`coalesce(sum(${ownAmount}), 0)`,
      inflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} > 0), 0)`,
      outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
    })
    .from(transactions)
    .where(spendingIn(start, end))
    .groupBy(transactions.categoryId);
  const nets = new Map<string, number>();
  let uncategorized = { inflow: 0, outflow: 0 };
  for (const r of rows) {
    if (r.categoryId) nets.set(r.categoryId, Number(r.net));
    else uncategorized = { inflow: Number(r.inflow), outflow: Number(r.outflow) };
  }
  return { nets, uncategorized };
});

export type CategoryMonthData = BudgetMonth & { month: YearMonth };

/** The month by category and group, against the budgets in force (see `budgetMonth`). */
export const getCategoryMonth = cache(async (month: YearMonth): Promise<CategoryMonthData> => {
  const [{ nets, uncategorized }, cats, groups, { categoryLines, groupLines }] = await Promise.all([
    monthNets(month),
    listBudgetCategories(),
    listCategoryGroups(),
    listBudgetLines(),
  ]);
  return { month, ...budgetMonth({ categories: cats, groups, nets, uncategorized, categoryLines, groupLines, month }) };
});

/** The month's spending accumulated day by day (index 0 = day 1), as in the month's `spent`. */
export const getDailySpent = cache(async (month: YearMonth): Promise<number[]> => {
  const { start, end } = monthRange(month);
  const [{ nets }, cats, rows] = await Promise.all([
    monthNets(month),
    listBudgetCategories(),
    db
      .select({
        date: transactions.date,
        categoryId: transactions.categoryId,
        net: sql<string>`coalesce(sum(${ownAmount}), 0)`,
        outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
      })
      .from(transactions)
      .where(spendingIn(start, end))
      .groupBy(transactions.date, transactions.categoryId),
  ]);
  const excluded = new Set(cats.filter((c) => c.excluded).map((c) => c.id));
  const days = Number(addDays(end, -1).slice(8, 10));
  return dailySpent(
    rows
      .filter((r) => r.categoryId === null || !excluded.has(r.categoryId))
      .map((r) => ({ date: r.date, categoryId: r.categoryId, net: Number(r.net), outflow: Number(r.outflow) })),
    nets,
    days,
  );
});

/**
 * Average monthly spending of the last complete categorized months, by category (positive cents),
 * on the same basis as the month's: a category by its net (a refund lowers it, an inflow spent
 * nothing), uncategorized money (key null) by its outflows.
 */
export const categoryAverages = cache(async (): Promise<Map<string | null, number>> => {
  const averages = new Map<string | null, number>();
  const current = currentYearMonth();
  const window = averageWindow(current, CATEGORIZED_SINCE, AVERAGE_MONTHS);
  if (!window) return averages;
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      month: sql<string>`to_char(${transactions.date}, 'YYYY-MM')`,
      net: sql<string>`sum(${ownAmount})`,
      outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
    })
    .from(transactions)
    .where(spendingIn(monthRange(window.from).start, monthRange(current).start))
    .groupBy(transactions.categoryId, sql`2`);
  // Month by month: a category that brought money in one month spent nothing that month.
  for (const r of rows) {
    const spent = r.categoryId === null ? -Number(r.outflow) : Math.max(0, -Number(r.net));
    averages.set(r.categoryId, (averages.get(r.categoryId) ?? 0) + spent);
  }
  for (const [id, total] of averages) averages.set(id, Math.round(total / window.count));
  return averages;
});

/**
 * Every month from the first categorized one (and at most since January of last year) to the
 * current one, each by category and group: the panel's history, year totals and chart.
 */
export const getBudgetHistory = cache(async (): Promise<CategoryMonthData[]> => {
  const current = currentYearMonth();
  const lastYear = `${Number(current.slice(0, 4)) - 1}-01` as YearMonth;
  const months: YearMonth[] = [];
  for (let m = CATEGORIZED_SINCE > lastYear ? CATEGORIZED_SINCE : lastYear; m <= current; m = shiftYearMonth(m, 1)) months.push(m);
  return Promise.all(months.map((m) => getCategoryMonth(m)));
});

export type CategoryTransaction = {
  id: string;
  date: IsoDate;
  description: string;
  amount: number;
  /** The goal that paid it (out of the budget), if any. */
  paidByGoal: string | null;
};

/**
 * The category's transactions in the month (the owner's part), newest first, those paid by a goal
 * included; how many there are, and what goals paid (positive cents, out of the budget).
 */
export async function listCategoryTransactions(
  categoryId: string,
  month: YearMonth,
  limit: number,
): Promise<{ items: CategoryTransaction[]; total: number; paidByGoals: number }> {
  const { start, end } = monthRange(month);
  const where = and(movedIn(start, end), eq(transactions.categoryId, categoryId));
  const [items, [counted]] = await Promise.all([
    db
      .select({
        id: transactions.id,
        date: transactions.date,
        description: transactions.description,
        amount: sql<number>`${ownAmount}`.mapWith(Number),
        paidByGoal: goals.name,
      })
      .from(transactions)
      .leftJoin(goalSpending, eq(goalSpending.transactionId, transactions.id))
      .leftJoin(goals, eq(goals.id, goalSpending.goalId))
      .where(where)
      .orderBy(desc(transactions.date), desc(transactions.createdAt))
      .limit(limit),
    db
      .select({
        n: count(),
        paid: sql<string>`coalesce(-sum(${ownAmount}) filter (where ${goalSpending.transactionId} is not null), 0)`,
      })
      .from(transactions)
      .leftJoin(goalSpending, eq(goalSpending.transactionId, transactions.id))
      .where(where),
  ]);
  return { items, total: counted?.n ?? 0, paidByGoals: Number(counted?.paid ?? 0) };
}
