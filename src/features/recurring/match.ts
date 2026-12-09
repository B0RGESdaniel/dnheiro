import { addDays, type IsoDate } from "@/lib/dates";
import {
  amountMatches,
  daysBetween,
  duePeriods,
  expectedDate,
  type Period,
  type Schedule,
} from "./schedule";

/** How far from the expected date a matching transaction is still worth asking about. */
export const NEAR_DAYS = 10;

/** One expected charge of a recurring item. */
export type MatchCharge = {
  id: string;
  expectedAmount: number;
  tolerancePct: number;
  /** Compiled pattern, tested against the normalized description. */
  test: (normalizedDescription: string) => boolean;
};

export type MatchExpense = Schedule & {
  id: string;
  accountId: string | null;
  /** Oldest first. Each is expected once per period. */
  charges: MatchCharge[];
};

export type MatchTransaction = {
  id: string;
  accountId: string;
  date: IsoDate;
  amount: number;
  normalizedDescription: string;
  recurringExpenseId: string | null;
  recurringChargeId: string | null;
  recurringPeriod: Period | null;
};

export type RecurringLink = { transactionId: string; expenseId: string; chargeId: string; period: Period };

/** Cases matching can't settle alone; Revisão asks about them. */
export type ReviewItem =
  | { kind: "ambiguous"; expenseId: string; chargeId: string; period: Period; transactionIds: string[] }
  | { kind: "check"; expenseId: string; chargeId: string; period: Period; transactionId: string; reason: "amount" | "date" }
  | { kind: "missing"; expenseId: string; chargeId: string; period: Period; expected: IsoDate };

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
 * One occurrence per charge and period. A charge's period with exactly one transaction of the
 * right sign matching its pattern, amount and window gets it linked; two or more, or one with
 * the wrong amount or a bit off the window, go to review; nothing at all after the window is
 * "missing". Exact links of every charge come first, so a sibling charge's transaction is never
 * asked about as this one's. Once a period is linked, other matching ones are one-offs.
 */
export function matchRecurring({ expenses, transactions, rejections, skips = new Set(), today }: MatchInput): {
  links: RecurringLink[];
  review: ReviewItem[];
} {
  const used = new Set(transactions.filter((t) => t.recurringChargeId).map((t) => t.id));
  const links: RecurringLink[] = [];
  const review: ReviewItem[] = [];

  for (const expense of expenses) {
    const periods = duePeriods(expense, today).filter((p) => !skips.has(skipKey(expense.id, p)));
    const candidates = transactions.filter(
      (t) =>
        // Recurring items are outflows only.
        t.amount < 0 &&
        !t.recurringChargeId &&
        (!expense.accountId || t.accountId === expense.accountId) &&
        !rejections.has(rejectionKey(t.id, expense.id)),
    );
    const open: { charge: MatchCharge; period: Period; matching: MatchTransaction[] }[] = [];

    for (const charge of expense.charges) {
      const linked = new Set(transactions.filter((t) => t.recurringChargeId === charge.id).map((t) => t.recurringPeriod));
      const matching = candidates.filter((t) => charge.test(t.normalizedDescription));
      for (const period of periods) {
        if (linked.has(period)) continue;
        const expected = expectedDate(expense, period);
        const exact = matching.filter(
          (t) =>
            !used.has(t.id) &&
            Math.abs(daysBetween(expected, t.date)) <= expense.windowDays &&
            amountMatches(t.amount, charge.expectedAmount, charge.tolerancePct),
        );
        if (exact.length === 1) {
          used.add(exact[0]!.id);
          links.push({ transactionId: exact[0]!.id, expenseId: expense.id, chargeId: charge.id, period });
        } else if (exact.length > 1) {
          review.push({ kind: "ambiguous", expenseId: expense.id, chargeId: charge.id, period, transactionIds: exact.map((t) => t.id) });
        } else {
          open.push({ charge, period, matching });
        }
      }
    }

    for (const { charge, period, matching } of open) {
      const expected = expectedDate(expense, period);
      const distance = (t: MatchTransaction) => Math.abs(daysBetween(expected, t.date));
      const near = matching
        .filter((t) => !used.has(t.id) && distance(t) <= NEAR_DAYS)
        .sort((a, b) => distance(a) - distance(b))[0];
      const base = { expenseId: expense.id, chargeId: charge.id, period };
      if (near) {
        review.push({ ...base, kind: "check", transactionId: near.id, reason: distance(near) <= expense.windowDays ? "amount" : "date" });
      } else if (daysBetween(expected, today) > expense.windowDays) {
        review.push({ ...base, kind: "missing", expected });
      }
    }
  }
  return { links, review };
}

export type DateRange = { from: IsoDate; to: IsoDate };

/**
 * Where an unlinked transaction can still change matching: around each due, unskipped period
 * that some charge hasn't got yet, as far as review looks (the larger of the window and
 * NEAR_DAYS). Outside these ranges matchRecurring ignores it, so loading only them gives the
 * same result as the whole history, however long it gets. Overlapping ranges are merged.
 */
export function candidateRanges({
  expenses,
  linked,
  skips = new Set(),
  today,
}: {
  expenses: MatchExpense[];
  linked: readonly { recurringChargeId: string | null; recurringPeriod: Period | null }[];
  skips?: ReadonlySet<string>;
  today: IsoDate;
}): DateRange[] {
  const taken = new Set(linked.map((t) => `${t.recurringChargeId}:${t.recurringPeriod}`));
  const ranges: DateRange[] = [];
  for (const expense of expenses) {
    const radius = Math.max(expense.windowDays, NEAR_DAYS);
    for (const period of duePeriods(expense, today)) {
      if (skips.has(skipKey(expense.id, period))) continue;
      if (expense.charges.every((c) => taken.has(`${c.id}:${period}`))) continue;
      const expected = expectedDate(expense, period);
      ranges.push({ from: addDays(expected, -radius), to: addDays(expected, radius) });
    }
  }
  ranges.sort((a, b) => a.from.localeCompare(b.from));
  const merged: DateRange[] = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range.from <= addDays(last.to, 1)) {
      if (range.to > last.to) last.to = range.to;
    } else merged.push({ ...range });
  }
  return merged;
}

