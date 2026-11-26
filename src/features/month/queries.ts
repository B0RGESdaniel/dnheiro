import "server-only";
import { and, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { categories, transactions } from "@/db/schema";
import { monthRange, type YearMonth } from "@/lib/dates";
import { summarizeMonth, type MonthSummary } from "./summary";
import { ownAmount } from "@/features/debts/split-sql";

export type MonthOverview = MonthSummary & {
  /** Part of `expense` (≤ 0) that are occurrences of fixed expenses; the rest is variable. */
  fixedExpense: number;
};

export async function getMonthSummary(month: YearMonth): Promise<MonthOverview> {
  const { start, end } = monthRange(month);
  const [rows, categoryRows, [fixed]] = await Promise.all([
    db
      .select({
        categoryId: transactions.categoryId,
        inflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} > 0), 0)`,
        outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
      })
      .from(transactions)
      .where(and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.isTransfer, false)))
      .groupBy(transactions.categoryId),
    db.select({ id: categories.id, name: categories.name, color: categories.color, parentId: categories.parentId }).from(categories),
    db
      .select({ total: sql<string>`coalesce(sum(${ownAmount}), 0)` })
      .from(transactions)
      .where(
        and(
          gte(transactions.date, start),
          lt(transactions.date, end),
          eq(transactions.isTransfer, false),
          lt(transactions.amount, 0),
          isNotNull(transactions.recurringExpenseId),
        ),
      ),
  ]);

  // sum() over integers is bigint in Postgres and arrives as a string.
  const summary = summarizeMonth(
    rows.map((r) => ({ categoryId: r.categoryId, inflow: Number(r.inflow), outflow: Number(r.outflow) })),
    categoryRows,
  );
  return { ...summary, fixedExpense: Number(fixed?.total ?? 0) };
}
