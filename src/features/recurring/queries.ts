import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, FINANCE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { and, asc, desc, eq, gte, isNotNull, isNull, lt, lte } from "drizzle-orm";
import { db } from "@/db";
import { accounts, categories, recurringCharges, recurringExpenses, recurringSkips, transactions, type RecurringCharge } from "@/db/schema";
import { addDays, type IsoDate } from "@/lib/dates";
import { totalExpected } from "./charges";
import type { ReviewItem } from "./match";
import { previewRecurringMatch } from "./service";

export type Occurrence = { id: string; date: string; amount: number; description: string; period: string; chargeId: string | null };

export type RecurringListItem = typeof recurringExpenses.$inferSelect & {
  /** Oldest first. */
  charges: RecurringCharge[];
  /** Per period: the sum of the charges. */
  expectedAmount: number;
  categoryName: string | null;
  categoryColor: string | null;
  accountName: string | null;
  accountColor: string | null;
  /** Newest first. */
  occurrences: Occurrence[];
};

/** Deduped per request: the month page and the cash-flow projection both read it. */
export const listRecurringExpenses = cached(async (_key: CacheKey): Promise<RecurringListItem[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const [expenses, charges, linked] = await Promise.all([
    db
      .select({
        expense: recurringExpenses,
        categoryName: categories.name,
        categoryColor: categories.color,
        accountName: accounts.name,
        accountColor: accounts.color,
      })
      .from(recurringExpenses)
      .leftJoin(categories, eq(categories.id, recurringExpenses.categoryId))
      .leftJoin(accounts, eq(accounts.id, recurringExpenses.accountId))
      .orderBy(asc(recurringExpenses.day), asc(recurringExpenses.name)),
    db.select().from(recurringCharges).orderBy(asc(recurringCharges.createdAt), asc(recurringCharges.id)),
    db
      .select({
        id: transactions.id,
        expenseId: transactions.recurringExpenseId,
        date: transactions.date,
        amount: transactions.amount,
        description: transactions.description,
        period: transactions.recurringPeriod,
        chargeId: transactions.recurringChargeId,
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
  const chargesOf = new Map<string, RecurringCharge[]>();
  for (const c of charges) chargesOf.set(c.recurringExpenseId, [...(chargesOf.get(c.recurringExpenseId) ?? []), c]);
  return expenses.map(({ expense, ...rest }) => {
    const own = chargesOf.get(expense.id) ?? [];
    return { ...expense, ...rest, charges: own, expectedAmount: totalExpected(own), occurrences: byExpense.get(expense.id) ?? [] };
  });
});

/** Periods the user said had no occurrence, by fixed item. Deduped per request. */
export const listRecurringSkips = cached(async (_key: CacheKey): Promise<Map<string, string[]>> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  const rows = await db
    .select({ expenseId: recurringSkips.recurringExpenseId, period: recurringSkips.period })
    .from(recurringSkips);
  const skipped = new Map<string, string[]>();
  for (const s of rows) skipped.set(s.expenseId, [...(skipped.get(s.expenseId) ?? []), s.period]);
  return skipped;
});

/** How far from the expected date the "pick the transaction" list looks. */
const PICKER_DAYS = 15;

export type OccurrenceCandidate = {
  id: string;
  date: IsoDate;
  amount: number;
  description: string;
  accountName: string;
  accountColor: string;
};

/** Unlinked outflows near the expected date, to pick a late period's occurrence by hand. */
export const listOccurrenceCandidates = cached(async (_key: CacheKey, expected: IsoDate): Promise<OccurrenceCandidate[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({
      id: transactions.id,
      date: transactions.date,
      amount: transactions.amount,
      description: transactions.description,
      accountName: accounts.name,
      accountColor: accounts.color,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        lt(transactions.amount, 0),
        isNull(transactions.recurringExpenseId),
        gte(transactions.date, addDays(expected, -PICKER_DAYS)),
        lte(transactions.date, addDays(expected, PICKER_DAYS)),
      ),
    )
    .orderBy(transactions.date);
});

/** How far back the "Novo recorrente" list looks. */
const RECENT_DAYS = 15;

export type RecentOutflow = {
  id: string;
  date: IsoDate;
  amount: number;
  description: string;
  accountName: string;
  categoryId: string | null;
};

/** Recent regular outflows not yet in a recurring item, installments out: the starting point of a new one. Newest first. */
export const listRecentLooseOutflows = cached(async ({ today }: CacheKey): Promise<RecentOutflow[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({
      id: transactions.id,
      date: transactions.date,
      amount: transactions.amount,
      description: transactions.description,
      accountName: accounts.name,
      categoryId: transactions.categoryId,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        eq(transactions.kind, "regular"),
        lt(transactions.amount, 0),
        isNull(transactions.recurringExpenseId),
        isNull(transactions.installmentTotal),
        gte(transactions.date, addDays(today, -RECENT_DAYS)),
      ),
    )
    .orderBy(desc(transactions.date), asc(transactions.description));
});

/** What matching would ask about now, missing periods included (Recorrentes shows those). */
export const listRecurringReview = cached(async ({ today }: CacheKey): Promise<ReviewItem[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  return (await previewRecurringMatch(today)).review;
});
