import "server-only";
import { and, eq, gt, gte, isNull, lt, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { budgetLines, plannedEntries, spendingTargets, transactions } from "@/db/schema";
import { ownAmount } from "@/features/debts/split-sql";
import { currentYearMonth, monthRange, type IsoDate, type YearMonth } from "@/lib/dates";
import type { BudgetLine } from "./budget";
import type { TargetLine } from "./capacity";
import { averageWindow } from "./plan";

/** Months behind the day-to-day averages. */
const AVERAGE_MONTHS = 3;

/** Transactions before it are left without a category on purpose. */
const CATEGORIZED_SINCE: YearMonth = "2026-09";

export const listBudgetLines = cache(async (): Promise<BudgetLine[]> =>
  db
    .select({
      id: budgetLines.id,
      month: budgetLines.month,
      categoryId: budgetLines.categoryId,
      amount: budgetLines.amount,
    })
    .from(budgetLines),
);

export const listSpendingTargets = cache(async (): Promise<TargetLine[]> =>
  db.select({ month: spendingTargets.month, amount: spendingTargets.amount }).from(spendingTargets),
);

/**
 * Day-to-day transactions dated in [start, end): what Fixos and the funds already cover is left
 * out — transfers, recurring and installment outflows, expenses paid with a fund's money and the
 * transactions of a planned expense.
 */
export function dayToDay(start: IsoDate, end: IsoDate) {
  return and(
    gte(transactions.date, start),
    lt(transactions.date, end),
    eq(transactions.isTransfer, false),
    isNull(transactions.paidByFundId),
    or(gt(transactions.amount, 0), and(isNull(transactions.recurringExpenseId), or(isNull(transactions.installmentTotal), lt(transactions.installmentTotal, 2)))),
    sql`not exists (select 1 from ${plannedEntries} where ${plannedEntries.transactionId} = ${transactions.id})`,
  );
}

/**
 * Average monthly day-to-day spending of the last complete categorized months, by category, on
 * the same basis as the month's spending. Categorized money goes by its net (a refund lowers it);
 * uncategorized money by its outflows only, since its inflows mean nothing in particular.
 */
export const variableAverages = cache(async (): Promise<Map<string | null, number>> => {
  const averages = new Map<string | null, number>();
  const window = averageWindow(currentYearMonth(), CATEGORIZED_SINCE, AVERAGE_MONTHS);
  if (!window) return averages;
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      net: sql<string>`sum(${ownAmount})`,
      outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
    })
    .from(transactions)
    .where(dayToDay(monthRange(window.from).start, monthRange(currentYearMonth()).start))
    .groupBy(transactions.categoryId);
  for (const r of rows) {
    const spent = r.categoryId === null ? -Number(r.outflow) : Math.max(0, -Number(r.net));
    if (spent > 0) averages.set(r.categoryId, Math.round(spent / window.count));
  }
  return averages;
});

/** Average monthly day-to-day spending of the last complete months, all categories together. */
export const dayToDayAverage = cache(async (): Promise<number> => [...(await variableAverages()).values()].reduce((sum, v) => sum + v, 0));
