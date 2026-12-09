import "server-only";
import { and, eq, gte, inArray, lt, min, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { investmentMovements, transactions } from "@/db/schema";
import { listBudgetCategories, listCategoryGroups, spendingIn } from "@/features/budget/queries";
import { ownAmount } from "@/features/splits/split-sql";
import { monthRange, type YearMonth } from "@/lib/dates";
import { buildMonthFacts, monthsOf, type CompositionKind, type HistoryWindow, type MonthFacts, type SpendingRow } from "./history";

const monthOf = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;

/** Mutually exclusive, in this order: an installment, else a recurring occurrence, else the rest. */
const kindOf = sql<CompositionKind>`case
  when ${transactions.installmentTotal} >= 2 then 'installments'
  when ${transactions.recurringExpenseId} is not null then 'recurring'
  else 'other' end`;

/** Each month of the window: spending (accrual, budget basis), income (cash) and net deposits into investments. */
export const getMonthFacts = cache(async (from: YearMonth, to: YearMonth): Promise<MonthFacts[]> => {
  const start = monthRange(from).start;
  const end = monthRange(to).end;
  const [spending, income, invested, categories, groups] = await Promise.all([
    db
      .select({ month: monthOf, categoryId: transactions.categoryId, kind: kindOf, net: sql<string>`sum(${ownAmount})` })
      .from(transactions)
      .where(spendingIn(start, end))
      .groupBy(monthOf, transactions.categoryId, kindOf),
    db
      .select({ month: monthOf, total: sql<string>`sum(${ownAmount})` })
      .from(transactions)
      .where(and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.kind, "income")))
      .groupBy(monthOf),
    db
      .select({
        month: sql<string>`to_char(${investmentMovements.date}, 'YYYY-MM')`,
        total: sql<string>`sum(case when ${investmentMovements.type} = 'BUY' then ${investmentMovements.amount} else -${investmentMovements.amount} end)`,
      })
      .from(investmentMovements)
      .where(and(gte(investmentMovements.date, start), lt(investmentMovements.date, end), inArray(investmentMovements.type, ["BUY", "SELL"])))
      .groupBy(sql`1`),
    listBudgetCategories(),
    listCategoryGroups(),
  ]);
  return buildMonthFacts({
    months: monthsOf({ from, to }),
    spending: spending.map((r): SpendingRow => ({ month: r.month, categoryId: r.categoryId, kind: r.kind, net: Number(r.net) })),
    income: new Map(income.map((r) => [r.month, Number(r.total)])),
    invested: new Map(invested.map((r) => [r.month, Number(r.total)])),
    categories,
    groupIds: new Set(groups.map((g) => g.id)),
  });
});

/** The month of the oldest transaction: a comparison before it has no data. Null when there is none. */
export const getFirstMonth = cache(async (): Promise<YearMonth | null> => {
  const [row] = await db.select({ first: min(transactions.date) }).from(transactions);
  return row?.first ? row.first.slice(0, 7) : null;
});

/** Facts of a window and, beside it, of the one it is compared with (null when there is no data for it). */
export async function getHistory(window: HistoryWindow, comparison: HistoryWindow | null) {
  const [facts, before] = await Promise.all([
    getMonthFacts(window.from, window.to),
    comparison ? getMonthFacts(comparison.from, comparison.to) : Promise.resolve(null),
  ]);
  return { facts, before };
}
