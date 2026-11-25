import "server-only";
import { and, asc, eq, gte, isNull, ne, or, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { recurringExpenses, recurringRejections, recurringSkips, transactions } from "@/db/schema";
import { compilePattern } from "@/features/rules/engine";
import { todayInSaoPaulo } from "@/lib/dates";
import { matchRecurring, NEAR_DAYS, rejectionKey, skipKey, type MatchExpense, type ReviewItem } from "./match";

function shiftDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function loadMatchInput() {
  const expenses = await db.select().from(recurringExpenses).orderBy(asc(recurringExpenses.createdAt));
  const compiled: (MatchExpense & { categoryId: string | null })[] = expenses.flatMap((e) => {
    const test = compilePattern(e.matchType, e.pattern);
    return test ? [{ ...e, test }] : [];
  });
  if (compiled.length === 0) return null;

  const earliest = compiled.reduce((min, e) => (e.startDate < min ? e.startDate : min), compiled[0]!.startDate);
  const [rows, rejected, skipped] = await Promise.all([
    db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        date: transactions.date,
        amount: transactions.amount,
        normalizedDescription: transactions.normalizedDescription,
        recurringExpenseId: transactions.recurringExpenseId,
        recurringPeriod: transactions.recurringPeriod,
      })
      .from(transactions)
      .where(
        or(
          isNotNull(transactions.recurringExpenseId),
          and(ne(transactions.amount, 0), gte(transactions.date, shiftDays(earliest, -NEAR_DAYS))),
        ),
      ),
    db.select().from(recurringRejections),
    db.select().from(recurringSkips),
  ]);
  return {
    expenses: compiled,
    transactions: rows,
    rejections: new Set(rejected.map((r) => rejectionKey(r.transactionId, r.recurringExpenseId))),
    skips: new Set(skipped.map((s) => skipKey(s.recurringExpenseId, s.period))),
    today: todayInSaoPaulo(),
  };
}

/** What matching would do now, without writing (sync preview, review counts). */
export async function previewRecurringMatch(): Promise<{ links: number; review: ReviewItem[] }> {
  const input = await loadMatchInput();
  if (!input) return { links: 0, review: [] };
  const { links, review } = matchRecurring(input);
  return { links: links.length, review };
}

/**
 * Links new occurrences of fixed expenses. A linked transaction without a category takes
 * the expense's. Returns how many were linked.
 */
export async function runRecurringMatch(): Promise<number> {
  const input = await loadMatchInput();
  if (!input) return 0;
  const categoryOf = new Map(input.expenses.map((e) => [e.id, e.categoryId]));
  let linked = 0;
  for (const link of matchRecurring(input).links) {
    try {
      const updated = await db
        .update(transactions)
        .set({
          recurringExpenseId: link.expenseId,
          recurringPeriod: link.period,
          categoryId: sql`coalesce(${transactions.categoryId}, ${categoryOf.get(link.expenseId) ?? null}::uuid)`,
        })
        .where(and(eq(transactions.id, link.transactionId), isNull(transactions.recurringExpenseId)))
        .returning({ id: transactions.id });
      linked += updated.length;
    } catch (error) {
      // The period got an occurrence meanwhile (unique index): nothing to do.
      if (!isUniqueViolation(error)) throw error;
    }
  }
  return linked;
}
