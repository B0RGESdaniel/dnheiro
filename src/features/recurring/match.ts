import type { IsoDate } from "@/lib/dates";
import {
  amountMatches,
  daysBetween,
  duePeriods,
  expectedDate,
  hasDirection,
  type Direction,
  type Period,
  type Schedule,
} from "./schedule";

/** How far from the expected date a matching transaction is still worth asking about. */
export const NEAR_DAYS = 10;

export type MatchExpense = Schedule & {
  id: string;
  accountId: string | null;
  direction: Direction;
  expectedAmount: number;
  tolerancePct: number;
  /** Compiled pattern, tested against the normalized description. */
  test: (normalizedDescription: string) => boolean;
};

export type MatchTransaction = {
  id: string;
  accountId: string;
  date: IsoDate;
  amount: number;
  normalizedDescription: string;
  recurringExpenseId: string | null;
  recurringPeriod: Period | null;
};

export type RecurringLink = { transactionId: string; expenseId: string; period: Period };

/** Cases matching can't settle alone; the Inbox (phase 2) asks about them. */
export type ReviewItem =
  | { kind: "ambiguous"; expenseId: string; period: Period; transactionIds: string[] }
  | { kind: "check"; expenseId: string; period: Period; transactionId: string; reason: "amount" | "date" }
  | { kind: "missing"; expenseId: string; period: Period; expected: IsoDate };

export type MatchInput = {
  /** Oldest first: when two expenses want the same transaction, the older one wins. */
  expenses: MatchExpense[];
  transactions: MatchTransaction[];
  /** `${transactionId}:${expenseId}` pairs the user said are not occurrences. */
  rejections: ReadonlySet<string>;
  /** `${expenseId}:${period}` periods the user said had no occurrence. */
  skips?: ReadonlySet<string>;
  today: IsoDate;
};

export const rejectionKey = (transactionId: string, expenseId: string) => `${transactionId}:${expenseId}`;
export const skipKey = (expenseId: string, period: Period) => `${expenseId}:${period}`;

/**
 * One occurrence per period. A period with exactly one transaction of the right sign matching pattern, amount
 * and window gets it linked; two or more, or one with the wrong amount or a bit off the
 * window, go to review; nothing at all after the window is "missing". Once a period is
 * linked, other matching ones are one-offs and nothing is asked.
 */
export function matchRecurring({ expenses, transactions, rejections, skips = new Set(), today }: MatchInput): {
  links: RecurringLink[];
  review: ReviewItem[];
} {
  const used = new Set(transactions.filter((t) => t.recurringExpenseId).map((t) => t.id));
  const links: RecurringLink[] = [];
  const review: ReviewItem[] = [];

  for (const expense of expenses) {
    const linked = new Set(
      transactions.filter((t) => t.recurringExpenseId === expense.id).map((t) => t.recurringPeriod),
    );
    const matching = transactions.filter(
      (t) =>
        hasDirection(t.amount, expense.direction) &&
        !t.recurringExpenseId &&
        (!expense.accountId || t.accountId === expense.accountId) &&
        !rejections.has(rejectionKey(t.id, expense.id)) &&
        expense.test(t.normalizedDescription),
    );

    for (const period of duePeriods(expense, today)) {
      if (linked.has(period) || skips.has(skipKey(expense.id, period))) continue;
      const expected = expectedDate(expense, period);
      const distance = (t: MatchTransaction) => Math.abs(daysBetween(expected, t.date));
      const free = matching.filter((t) => !used.has(t.id));
      const onTime = free.filter((t) => distance(t) <= expense.windowDays);
      const exact = onTime.filter((t) => amountMatches(t.amount, expense.expectedAmount, expense.tolerancePct));

      if (exact.length === 1) {
        const [hit] = exact;
        used.add(hit!.id);
        links.push({ transactionId: hit!.id, expenseId: expense.id, period });
        continue;
      }
      if (exact.length > 1) {
        review.push({ kind: "ambiguous", expenseId: expense.id, period, transactionIds: exact.map((t) => t.id) });
        continue;
      }
      const near = free.filter((t) => distance(t) <= NEAR_DAYS).sort((a, b) => distance(a) - distance(b))[0];
      if (near) {
        review.push({
          kind: "check",
          expenseId: expense.id,
          period,
          transactionId: near.id,
          reason: distance(near) <= expense.windowDays ? "amount" : "date",
        });
        continue;
      }
      if (daysBetween(expected, today) > expense.windowDays) {
        review.push({ kind: "missing", expenseId: expense.id, period, expected });
      }
    }
  }
  return { links, review };
}
