import "server-only";
import { and, asc, between, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { accounts, recurringCharges, recurringExpenses, recurringRejections, recurringSkips, transactions } from "@/db/schema";
import type { ReviewExpense } from "@/features/review/items";
import { reviewColumns } from "@/features/review/columns";
import { compilePattern } from "@/features/rules/engine";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { candidateRanges, matchRecurring, rejectionKey, skipKey, type MatchExpense, type ReviewItem } from "./match";

const matchColumns = {
  id: transactions.id,
  accountId: transactions.accountId,
  date: transactions.date,
  amount: transactions.amount,
  normalizedDescription: transactions.normalizedDescription,
  recurringExpenseId: transactions.recurringExpenseId,
  recurringChargeId: transactions.recurringChargeId,
  recurringPeriod: transactions.recurringPeriod,
};

/**
 * Everything matching needs: the occurrences already linked, and only the unlinked outflows
 * inside the ranges where they can still matter (candidateRanges), not the whole history.
 */
async function loadMatchInput(today: IsoDate = todayInSaoPaulo()) {
  const [expenses, charges, linked, rejected, skipped] = await Promise.all([
    db.select().from(recurringExpenses).orderBy(asc(recurringExpenses.createdAt)),
    db.select().from(recurringCharges).orderBy(asc(recurringCharges.createdAt), asc(recurringCharges.id)),
    db.select(matchColumns).from(transactions).where(isNotNull(transactions.recurringChargeId)),
    db.select().from(recurringRejections),
    db.select().from(recurringSkips),
  ]);
  const compiled: (MatchExpense & { categoryId: string | null; name: string })[] = expenses.flatMap((e) => {
    const own = charges.flatMap((c) => {
      const test = c.recurringExpenseId === e.id ? compilePattern(c.matchType, c.pattern) : null;
      return test ? [{ id: c.id, expectedAmount: c.expectedAmount, tolerancePct: c.tolerancePct, test }] : [];
    });
    return own.length > 0 ? [{ ...e, charges: own }] : [];
  });
  if (compiled.length === 0) return null;

  const skips = new Set(skipped.map((s) => skipKey(s.recurringExpenseId, s.period)));
  const ranges = candidateRanges({ expenses: compiled, linked, skips, today });
  const candidates =
    ranges.length === 0
      ? []
      : await db
          // With what the review shows: its questions are only about these.
          .select({ ...matchColumns, ...reviewColumns })
          .from(transactions)
          .innerJoin(accounts, eq(accounts.id, transactions.accountId))
          .where(
            and(
              isNull(transactions.recurringChargeId),
              // Recurring items are outflows only (matchRecurring ignores the rest).
              lt(transactions.amount, 0),
              or(...ranges.map((r) => between(transactions.date, r.from, r.to))),
            ),
          );
  return {
    expenses: compiled,
    transactions: [...linked, ...candidates],
    candidates,
    rejections: new Set(rejected.map((r) => rejectionKey(r.transactionId, r.recurringExpenseId))),
    skips,
    today,
  };
}

type Candidate = NonNullable<Awaited<ReturnType<typeof loadMatchInput>>>["candidates"][number];

/**
 * What matching would do now, without writing (sync preview, review counts), with the charges and
 * the transactions its questions are about, so the review needs no second trip.
 */
export async function previewRecurringMatch(today: IsoDate = todayInSaoPaulo()): Promise<{
  links: number;
  review: ReviewItem[];
  charges: Map<string, ReviewExpense>;
  transactions: Map<string, Candidate>;
}> {
  const input = await loadMatchInput(today);
  if (!input) return { links: 0, review: [], charges: new Map(), transactions: new Map() };
  const { links, review } = matchRecurring(input);
  const charges = new Map(
    input.expenses.flatMap((e) =>
      e.charges.map((c): [string, ReviewExpense] => [c.id, { id: e.id, chargeId: c.id, name: e.name, expectedAmount: c.expectedAmount, cadence: e.cadence }]),
    ),
  );
  return { links: links.length, review, charges, transactions: new Map(input.candidates.map((c) => [c.id, c])) };
}

/**
 * Links new occurrences of the recurring items' charges. A linked transaction without a category
 * takes the item's. Returns how many were linked.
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
          recurringChargeId: link.chargeId,
          recurringPeriod: link.period,
          categoryId: sql`coalesce(${transactions.categoryId}, ${categoryOf.get(link.expenseId) ?? null}::uuid)`,
        })
        .where(and(eq(transactions.id, link.transactionId), isNull(transactions.recurringChargeId)))
        .returning({ id: transactions.id });
      linked += updated.length;
    } catch (error) {
      // The period got an occurrence meanwhile (unique index): nothing to do.
      if (!isUniqueViolation(error)) throw error;
    }
  }
  return linked;
}
