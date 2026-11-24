import "server-only";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { categories, transactions } from "@/db/schema";
import { monthRange, type YearMonth } from "@/lib/dates";
import { summarizeMonth, type MonthSummary } from "./summary";

export async function getMonthSummary(month: YearMonth): Promise<MonthSummary> {
  const { start, end } = monthRange(month);
  const [rows, categoryRows] = await Promise.all([
    db
      .select({
        categoryId: transactions.categoryId,
        inflow: sql<string>`coalesce(sum(${transactions.amount}) filter (where ${transactions.amount} > 0), 0)`,
        outflow: sql<string>`coalesce(sum(${transactions.amount}) filter (where ${transactions.amount} < 0), 0)`,
      })
      .from(transactions)
      .where(and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.isTransfer, false)))
      .groupBy(transactions.categoryId),
    db.select({ id: categories.id, name: categories.name, color: categories.color }).from(categories),
  ]);

  // sum() over integers is bigint in Postgres and arrives as a string.
  return summarizeMonth(
    rows.map((r) => ({ categoryId: r.categoryId, inflow: Number(r.inflow), outflow: Number(r.outflow) })),
    categoryRows,
  );
}
