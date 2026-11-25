import "server-only";
import { asc, desc, eq, isNotNull } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, categories, recurringExpenses, recurringSkips, transactions } from "@/db/schema";

export type Occurrence = { id: string; date: string; amount: number; description: string; period: string };

export type RecurringListItem = typeof recurringExpenses.$inferSelect & {
  categoryName: string | null;
  categoryColor: string | null;
  accountName: string | null;
  /** Newest first. */
  occurrences: Occurrence[];
};

/** Deduped per request: the month page and the cash-flow projection both read it. */
export const listRecurringExpenses = cache(async (): Promise<RecurringListItem[]> => {
  const [expenses, linked] = await Promise.all([
    db
      .select({
        expense: recurringExpenses,
        categoryName: categories.name,
        categoryColor: categories.color,
        accountName: accounts.name,
      })
      .from(recurringExpenses)
      .leftJoin(categories, eq(categories.id, recurringExpenses.categoryId))
      .leftJoin(accounts, eq(accounts.id, recurringExpenses.accountId))
      .orderBy(asc(recurringExpenses.day), asc(recurringExpenses.name)),
    db
      .select({
        id: transactions.id,
        expenseId: transactions.recurringExpenseId,
        date: transactions.date,
        amount: transactions.amount,
        description: transactions.description,
        period: transactions.recurringPeriod,
      })
      .from(transactions)
      .where(isNotNull(transactions.recurringExpenseId))
      .orderBy(desc(transactions.date)),
  ]);

  const byExpense = new Map<string, Occurrence[]>();
  for (const { expenseId, period, ...occurrence } of linked) {
    if (!expenseId || !period) continue;
    byExpense.set(expenseId, [...(byExpense.get(expenseId) ?? []), { ...occurrence, period }]);
  }
  return expenses.map(({ expense, ...rest }) => ({ ...expense, ...rest, occurrences: byExpense.get(expense.id) ?? [] }));
});

/** Periods the user said had no occurrence, by fixed item. Deduped per request. */
export const listRecurringSkips = cache(async (): Promise<Map<string, string[]>> => {
  const rows = await db
    .select({ expenseId: recurringSkips.recurringExpenseId, period: recurringSkips.period })
    .from(recurringSkips);
  const skipped = new Map<string, string[]>();
  for (const s of rows) skipped.set(s.expenseId, [...(skipped.get(s.expenseId) ?? []), s.period]);
  return skipped;
});
