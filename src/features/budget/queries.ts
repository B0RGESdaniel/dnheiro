import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, FINANCE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { and, asc, count, desc, eq, gte, inArray, lt, notExists, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { budgetLines, categories, categoryGroups, goalSpending, goals, projects, transactions } from "@/db/schema";
import { ownAmount } from "@/features/splits/split-sql";
import { addDays, currentYearMonth, monthRange, shiftYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";
import type { BudgetLine } from "./budget";
import { averageWindow, budgetMonth, dailySpent, type BudgetCategory, type BudgetGroup, type BudgetMonth } from "./month";

/** Months behind the averages. */
const AVERAGE_MONTHS = 3;

/** Transactions before it are left without a category on purpose. */
export const CATEGORIZED_SINCE: YearMonth = "2026-09";

// The read* functions are uncached, for use inside other cached reads; the list* ones are cached.

/** The stored budgets, by category. */
export async function readBudgetLines(): Promise<BudgetLine[]> {
  return db.select({ id: budgetLines.id, month: budgetLines.month, ownerId: budgetLines.categoryId, amount: budgetLines.amount }).from(budgetLines);
}

export async function readBudgetCategories(): Promise<BudgetCategory[]> {
  return db
    .select({ id: categories.id, name: categories.name, color: categories.color, groupId: categories.groupId, excluded: categories.excluded })
    .from(categories)
    .orderBy(asc(categories.name));
}

export async function readCategoryGroups(): Promise<BudgetGroup[]> {
  return db
    .select({ id: categoryGroups.id, name: categoryGroups.name, position: categoryGroups.position })
    .from(categoryGroups)
    .orderBy(asc(categoryGroups.position), asc(categoryGroups.name));
}

export const listBudgetLines = cached(async (_key: CacheKey): Promise<BudgetLine[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return readBudgetLines();
});

export const listBudgetCategories = cached(async (_key: CacheKey): Promise<BudgetCategory[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return readBudgetCategories();
});

export const listCategoryGroups = cached(async (_key: CacheKey): Promise<BudgetGroup[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return readCategoryGroups();
});

/** Regular transactions (spending and refunds) dated in [start, end). */
function movedIn(start: IsoDate, end: IsoDate) {
  return and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.kind, "regular"));
}

/**
 * Regular transactions dated in [start, end) that count as spending: all but those paid by a goal.
 * Excluded categories are left out by the callers, which still show them apart.
 */
export function spendingIn(start: IsoDate, end: IsoDate) {
  return and(
    movedIn(start, end),
    notExists(db.select({ one: sql`1` }).from(goalSpending).where(eq(goalSpending.transactionId, transactions.id))),
  );
}

type MonthNets = { nets: Map<string, number>; uncategorized: number; income: number };

/**
 * Each month's regular money by category and without one (signed cents, the owner's part), and its
 * income, for the months from `from` to `to`: one query per kind, grouped by month.
 */
const netsByMonth = cache(async (from: YearMonth, to: YearMonth): Promise<Map<YearMonth, MonthNets>> => {
  const start = monthRange(from).start;
  const end = monthRange(to).end;
  const month = sql<YearMonth>`to_char(${transactions.date}, 'YYYY-MM')`;
  const [rows, incomeRows] = await Promise.all([
    db
      .select({ month, categoryId: transactions.categoryId, net: sql<string>`coalesce(sum(${ownAmount}), 0)` })
      .from(transactions)
      .where(spendingIn(start, end))
      .groupBy(month, transactions.categoryId),
    db
      .select({ month, income: sql<string>`coalesce(sum(${ownAmount}), 0)` })
      .from(transactions)
      .where(and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.kind, "income")))
      .groupBy(month),
  ]);
  const byMonth = new Map<YearMonth, MonthNets>();
  for (let m = from; m <= to; m = shiftYearMonth(m, 1)) byMonth.set(m, { nets: new Map(), uncategorized: 0, income: 0 });
  for (const r of rows) {
    const entry = byMonth.get(r.month);
    if (!entry) continue;
    if (r.categoryId) entry.nets.set(r.categoryId, Number(r.net));
    else entry.uncategorized = Number(r.net);
  }
  for (const r of incomeRows) {
    const entry = byMonth.get(r.month);
    if (entry) entry.income = Number(r.income);
  }
  return byMonth;
});

/** The categories, groups and budgets every month is read against. */
const budgetSetup = () => Promise.all([readBudgetCategories(), readCategoryGroups(), readBudgetLines()]);

export type IncomeItem = { id: string; date: IsoDate; description: string; amount: number; tagColor: string | null };

/** The month's latest income transactions (the owner's part), with their tag's color. */
export const listMonthIncome = cached(async (_key: CacheKey, month: YearMonth, limit: number): Promise<IncomeItem[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const { start, end } = monthRange(month);
  const rows = await db
    .select({ id: transactions.id, date: transactions.date, description: transactions.description, amount: ownAmount, tagColor: projects.color })
    .from(transactions)
    .leftJoin(projects, eq(projects.id, transactions.projectId))
    .where(and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.kind, "income")))
    .orderBy(desc(transactions.date), desc(transactions.amount))
    .limit(limit);
  return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
});

export type CategoryMonthData = BudgetMonth & { month: YearMonth };

/** The month by category and group, against the budgets in force (see `budgetMonth`). */
export const getCategoryMonth = cached(async (_key: CacheKey, month: YearMonth): Promise<CategoryMonthData> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const [byMonth, [cats, groups, categoryLines]] = await Promise.all([netsByMonth(month, month), budgetSetup()]);
  const { nets, uncategorized, income } = byMonth.get(month)!;
  return { month, ...budgetMonth({ categories: cats, groups, nets, uncategorized, income, categoryLines, month }) };
});

/** The month's spending accumulated day by day (index 0 = day 1), as in the month's `spent`. */
export const getDailySpent = cached(async (_key: CacheKey, month: YearMonth): Promise<number[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const { start, end } = monthRange(month);
  const [cats, rows] = await Promise.all([
    readBudgetCategories(),
    db
      .select({ date: transactions.date, categoryId: transactions.categoryId, net: sql<string>`coalesce(sum(${ownAmount}), 0)` })
      .from(transactions)
      .where(spendingIn(start, end))
      .groupBy(transactions.date, transactions.categoryId),
  ]);
  const excluded = new Set(cats.filter((c) => c.excluded).map((c) => c.id));
  const days = Number(addDays(end, -1).slice(8, 10));
  return dailySpent(
    rows
      .filter((r) => r.categoryId === null || !excluded.has(r.categoryId))
      .map((r) => ({ date: r.date, net: Number(r.net) })),
    days,
  );
});

/**
 * Average monthly spending of the last complete categorized months, by category (cents), on the
 * same basis as the month's: −net of the regular money, refunds included; key null = uncategorized.
 */
export const categoryAverages = cached(async (_key: CacheKey): Promise<Map<string | null, number>> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const averages = new Map<string | null, number>();
  const current = currentYearMonth();
  const window = averageWindow(current, CATEGORIZED_SINCE, AVERAGE_MONTHS);
  if (!window) return averages;
  const rows = await db
    .select({ categoryId: transactions.categoryId, net: sql<string>`sum(${ownAmount})` })
    .from(transactions)
    .where(spendingIn(monthRange(window.from).start, monthRange(current).start))
    .groupBy(transactions.categoryId);
  for (const r of rows) averages.set(r.categoryId, Math.round(-Number(r.net) / window.count));
  return averages;
});

/**
 * Every month from the first categorized one (and at most since January of last year) to the
 * current one, each by category and group: the panel's history, year totals and chart.
 */
export const getBudgetHistory = cached(async (_key: CacheKey): Promise<CategoryMonthData[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const current = currentYearMonth();
  const lastYear = `${Number(current.slice(0, 4)) - 1}-01` as YearMonth;
  const from = CATEGORIZED_SINCE > lastYear ? CATEGORIZED_SINCE : lastYear;
  const [byMonth, [cats, groups, categoryLines]] = await Promise.all([netsByMonth(from, current), budgetSetup()]);
  return [...byMonth].map(([month, { nets, uncategorized, income }]) => ({
    month,
    ...budgetMonth({ categories: cats, groups, nets, uncategorized, income, categoryLines, month }),
  }));
});

export type CategoryTransaction = {
  id: string;
  date: IsoDate;
  description: string;
  amount: number;
  /** The goal that paid it (out of the budget), if any. */
  paidByGoal: string | null;
  /** Set for a group's list, where the rows come from several categories. */
  category: { name: string; color: string } | null;
};

/**
 * The category's transactions in the month (the owner's part), newest first, those paid by a goal
 * included; how many there are, and what goals paid (positive cents, out of the budget).
 */
export const listCategoryTransactions = cached(async (_key: CacheKey, categoryIds: string[],
  month: YearMonth,
  limit: number,): Promise<{ items: CategoryTransaction[]; total: number; paidByGoals: number }> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const { start, end } = monthRange(month);
  const where = and(movedIn(start, end), categoryIds.length === 0 ? sql`false` : inArray(transactions.categoryId, categoryIds));
  const several = categoryIds.length > 1;
  const [rows, [counted]] = await Promise.all([
    db
      .select({
        id: transactions.id,
        date: transactions.date,
        description: transactions.description,
        amount: sql<number>`${ownAmount}`.mapWith(Number),
        paidByGoal: goals.name,
        categoryName: categories.name,
        categoryColor: categories.color,
      })
      .from(transactions)
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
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
  const items = rows.map(({ categoryName, categoryColor, ...row }) => ({
    ...row,
    category: several && categoryName !== null && categoryColor !== null ? { name: categoryName, color: categoryColor } : null,
  }));
  return { items, total: counted?.n ?? 0, paidByGoals: Number(counted?.paid ?? 0) };
});
