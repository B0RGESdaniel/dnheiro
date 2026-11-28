import "server-only";
import { and, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { budgetLines, transactions } from "@/db/schema";
import { ownAmount } from "@/features/debts/split-sql";
import { currentYearMonth, monthRange, shiftYearMonth } from "@/lib/dates";
import type { BudgetLine } from "./budget";

/** Months behind the day-to-day averages. */
const AVERAGE_MONTHS = 3;

export const listBudgetLines = cache(async (): Promise<BudgetLine[]> =>
  db
    .select({
      id: budgetLines.id,
      month: budgetLines.month,
      kind: budgetLines.kind,
      categoryId: budgetLines.categoryId,
      reserveId: budgetLines.reserveId,
      amount: budgetLines.amount,
    })
    .from(budgetLines),
);

/** [start, end) of the last `months` complete months. */
function recentMonths(months: number): { start: string; end: string } {
  const current = currentYearMonth();
  return { start: monthRange(shiftYearMonth(current, -months)).start, end: monthRange(current).start };
}

/**
 * Average monthly day-to-day spending of the last complete months, by category: recurring items
 * and installments left out. Categorized money goes by its net (a refund lowers it); uncategorized
 * money by its outflows only, since its inflows mean nothing in particular.
 */
export async function variableAverages(): Promise<Map<string | null, number>> {
  const { start, end } = recentMonths(AVERAGE_MONTHS);
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      net: sql<string>`sum(${ownAmount})`,
      outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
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
