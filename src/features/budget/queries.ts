import "server-only";
import { and, asc, eq, gt, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { budgetLines, budgetShares, categories, transactions } from "@/db/schema";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { currentYearMonth, monthRange, shiftYearMonth, type YearMonth } from "@/lib/dates";
import {
  budgetPlan,
  median,
  realityModel,
  resolveBudget,
  type BudgetLine,
  type BudgetModel,
  type BudgetPlan,
  type BudgetValue,
  type ShareLine,
} from "./budget";
import { capProgress, committedByCategory, type CapProgress, type CommittedParts } from "./progress";

/** Months of history behind the income reference. */
const INCOME_MONTHS = 6;
/** Months of history behind variable spending averages and the real split. */
const AVERAGE_MONTHS = 3;

export const listBudgetLines = cache(async (): Promise<BudgetLine[]> =>
  db
    .select({
      id: budgetLines.id,
      month: budgetLines.month,
      kind: budgetLines.kind,
      categoryId: budgetLines.categoryId,
      amount: budgetLines.amount,
    })
    .from(budgetLines),
);

export const listShareLines = cache(async (): Promise<ShareLine[]> =>
  db
    .select({ id: budgetShares.id, month: budgetShares.month, group: budgetShares.group, shareBp: budgetShares.shareBp })
    .from(budgetShares),
);

/** [start, end) of the last `months` complete months. */
function recentMonths(months: number): { start: string; end: string } {
  const current = currentYearMonth();
  return { start: monthRange(shiftYearMonth(current, -months)).start, end: monthRange(current).start };
}

/** Each category's net in the month (inflow + outflow), transfers excluded, as on the month page. */
async function categoryNets(month: YearMonth): Promise<Map<string, number>> {
  const { start, end } = monthRange(month);
  const rows = await db
    .select({ categoryId: transactions.categoryId, net: sql<string>`sum(${transactions.amount})` })
    .from(transactions)
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        isNotNull(transactions.categoryId),
      ),
    )
    .groupBy(transactions.categoryId);
  // sum() over integers arrives as a string.
  return new Map(rows.flatMap((r) => (r.categoryId ? [[r.categoryId, Number(r.net)]] : [])));
}

/** Installments and fixed expenses still to fall in the month, by category (none for past months). */
async function stillCommitted(month: YearMonth): Promise<Map<string | null, CommittedParts>> {
  if (month < currentYearMonth()) return new Map();
  const [installments, recurring, skipped] = await Promise.all([
    listInstallmentPlans(),
    listRecurringExpenses(),
    listRecurringSkips(),
  ]);
  return committedByCategory({
    month,
    installments,
    recurring: recurring.map((r) => ({
      ...r,
      settledPeriods: new Set([...r.occurrences.map((o) => o.period), ...(skipped.get(r.id) ?? [])]),
    })),
  });
}

/** Outflows that are fixos or installments. */
const isCommitted = or(isNotNull(transactions.recurringExpenseId), gt(transactions.installmentTotal, 1));

/** Fixed-expense occurrences and installments posted in [start, end), by category (positive cents). */
async function postedCommitted(start: string, end: string): Promise<Map<string | null, CommittedParts>> {
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      fixed: sql<string>`coalesce(-sum(${transactions.amount}) filter (where ${transactions.recurringExpenseId} is not null), 0)`,
      installments: sql<string>`coalesce(-sum(${transactions.amount}) filter (where ${transactions.recurringExpenseId} is null), 0)`,
    })
    .from(transactions)
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        lt(transactions.amount, 0),
        isCommitted,
      ),
    )
    .groupBy(transactions.categoryId);
  return new Map(rows.map((r) => [r.categoryId, { fixed: Number(r.fixed), installments: Number(r.installments) }]));
}

function addParts(...maps: Map<string | null, CommittedParts>[]): Map<string | null, CommittedParts> {
  const total = new Map<string | null, CommittedParts>();
  for (const map of maps) {
    for (const [key, parts] of map) {
      const sum = total.get(key) ?? { installments: 0, fixed: 0 };
      total.set(key, { installments: sum.installments + parts.installments, fixed: sum.fixed + parts.fixed });
    }
  }
  return total;
}

/**
 * Average monthly day-to-day spending of the last complete months, by category: fixos and
 * installments left out. Categorized money goes by its net (a refund lowers it); uncategorized
 * money by its outflows only, since its inflows mean nothing in particular.
 */
async function variableAverages(): Promise<Map<string | null, number>> {
  const { start, end } = recentMonths(AVERAGE_MONTHS);
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      net: sql<string>`sum(${transactions.amount})`,
      outflow: sql<string>`coalesce(sum(${transactions.amount}) filter (where ${transactions.amount} < 0), 0)`,
    })
    .from(transactions)
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        isNull(transactions.recurringExpenseId),
        or(isNull(transactions.installmentTotal), lte(transactions.installmentTotal, 1)),
      ),
    )
    .groupBy(transactions.categoryId);
  const averages = new Map<string | null, number>();
  for (const r of rows) {
    const spent = r.categoryId === null ? -Number(r.outflow) : Math.max(0, -Number(r.net));
    if (spent > 0) averages.set(r.categoryId, Math.round(spent / AVERAGE_MONTHS));
  }
  return averages;
}

/** Money that came in per month (transfers excluded) over [start, end). */
async function monthlyIncome(start: string, end: string): Promise<number[]> {
  const rows = await db
    .select({ total: sql<string>`sum(${transactions.amount})` })
    .from(transactions)
    .where(and(gte(transactions.date, start), lt(transactions.date, end), gt(transactions.amount, 0), eq(transactions.isTransfer, false)))
    .groupBy(sql`date_trunc('month', ${transactions.date})`);
  return rows.map((r) => Number(r.total));
}

/** How the income actually split over the last complete months. */
async function reality(variable: Map<string | null, number>): Promise<BudgetModel> {
  const { start, end } = recentMonths(AVERAGE_MONTHS);
  const [incomes, committed] = await Promise.all([monthlyIncome(start, end), postedCommitted(start, end)]);
  let fixed = 0;
  for (const parts of committed.values()) fixed += parts.fixed + parts.installments;
  return realityModel({
    income: incomes.reduce((a, b) => a + b, 0),
    fixed,
    variable: [...variable.values()].reduce((a, b) => a + b, 0) * AVERAGE_MONTHS,
  });
}

export type BudgetCap = {
  categoryId: string;
  name: string;
  color: string;
  value: BudgetValue;
  /** Fixed expenses and installments of the month in the category (posted + still to fall). */
  committed: CommittedParts;
  /** Recent monthly average of the category's day-to-day spending. */
  average: number;
  /** Against what was spent so far plus what's still to fall. */
  progress: CapProgress;
};

export type BudgetMonth = {
  month: YearMonth;
  income: BudgetValue | null;
  shares: Map<string, BudgetValue>;
  caps: BudgetCap[];
  plan: BudgetPlan;
  /** Median income of the last complete months, as a reference for the expected income. */
  incomeReference: number | null;
  /** The real split of recent months, as a model to start from. */
  reality: BudgetModel;
  /** Categories without a cap in force this month, with their average, to add one. */
  uncapped: { id: string; name: string; average: number; committed: number }[];
};

/** The budget in force in the month, with each cap's progress and the month's plan. Deduped per request. */
export const getBudgetMonth = cache(async (month: YearMonth): Promise<BudgetMonth> => {
  const { start, end } = monthRange(month);
  const recent = recentMonths(INCOME_MONTHS);
  const [lines, shares, allCategories, nets, still, posted, averages, incomes] = await Promise.all([
    listBudgetLines(),
    listShareLines(),
    db.select({ id: categories.id, name: categories.name, color: categories.color }).from(categories).orderBy(asc(categories.name)),
    categoryNets(month),
    stillCommitted(month),
    postedCommitted(start, end),
    variableAverages(),
    monthlyIncome(recent.start, recent.end),
  ]);
  const budget = resolveBudget(lines, shares, month);
  const committed = addParts(posted, still);
  const plan = budgetPlan({ budget, committed, variableAverage: averages });
  const none: CommittedParts = { installments: 0, fixed: 0 };

  const caps = allCategories.flatMap((category): BudgetCap[] => {
    const value = budget.caps.get(category.id);
    if (!value) return [];
    const remaining = still.get(category.id) ?? none;
    return [
      {
        categoryId: category.id,
        name: category.name,
        color: category.color,
        value,
        committed: committed.get(category.id) ?? none,
        average: averages.get(category.id) ?? 0,
        progress: capProgress(value.amount, nets.get(category.id) ?? 0, remaining.installments + remaining.fixed),
      },
    ];
  });
  const committedTotal = (id: string) => {
    const parts = committed.get(id) ?? none;
    return parts.installments + parts.fixed;
  };

  return {
    month,
    income: budget.income,
    shares: budget.shares,
    caps,
    plan,
    incomeReference: median(incomes),
    reality: await reality(averages),
    uncapped: allCategories
      .filter((c) => !budget.caps.has(c.id))
      .map(({ id, name }) => ({ id, name, average: averages.get(id) ?? 0, committed: committedTotal(id) })),
  };
});
