import type { IsoDate, YearMonth } from "@/lib/dates";
import { monthRange } from "@/lib/dates";
import type { BudgetValue } from "./budget";

/**
 * What the month can set aside: what came from the month before plus the income, minus the fixed
 * items and the day-to-day spending target. Negative when not even the target fits.
 */
export function monthCapacity(input: { carry: number; income: number; fixed: number; target: number }): number {
  return input.carry + input.income - input.fixed - input.target;
}

export type Allocation = {
  /** What each fund gets this month, by id (positive cents, 0 when nothing is left for it). */
  byFund: Map<string, number>;
  /** Capacity left after every fund took what it asks: it stays in the Livre. */
  slack: number;
};

/**
 * Splits the month's capacity among the funds in the order given: each takes what it asks
 * until the capacity runs out, so the first ones are protected and the last ones wait.
 */
export function allocateFunds(capacity: number, funds: readonly { id: string; asks: number }[]): Allocation {
  let left = Math.max(0, capacity);
  const byFund = new Map<string, number>();
  for (const f of funds) {
    const amount = Math.min(Math.max(0, f.asks), left);
    byFund.set(f.id, amount);
    left -= amount;
  }
  return { byFund, slack: left };
}

/** A stored spending target: `month` null is the default, a month's line overrides it for that month. */
export type TargetLine = { month: YearMonth | null; amount: number };

/** The day-to-day spending target in force in `month`, or null when none is set. */
export function resolveTarget(lines: readonly TargetLine[], month: YearMonth): BudgetValue | null {
  const base = lines.find((l) => l.month === null);
  const own = lines.find((l) => l.month === month);
  if (!own && !base) return null;
  return { amount: (own ?? base)!.amount, source: own ? "month" : "default", defaultAmount: own && base ? base.amount : null };
}

/** Rounds a suggested target to R$ 10. */
const toTens = (cents: number) => Math.round(cents / 1000) * 1000;

/** Shortcuts for the target: the recent average and a 10% cut from it, rounded to R$ 10. */
export function targetSuggestions(average: number): { average: number; cut: number } {
  return { average: toTens(average), cut: toTens(average * 0.9) };
}

type DebtInput = {
  direction: "in" | "out";
  /** Still to be paid or received (positive cents). */
  remaining: number;
  dueDate: IsoDate | null;
  /** Split expenses: their payments are settlements, never income. */
  split: boolean;
  status: "open" | "settled" | "closed";
};

/**
 * Open debts that count in `month`: what is still to be paid (Fixos) or received (Renda), due in
 * it. The current month also takes the overdue ones, still pending. Only the remaining counts:
 * a payment already made is in the month's transactions.
 */
export function debtsInMonth<T extends DebtInput>(debts: readonly T[], month: YearMonth, current: YearMonth): { payable: T[]; receivable: T[] } {
  const { start, end } = monthRange(month);
  const counts = (d: T) =>
    d.status === "open" &&
    d.remaining > 0 &&
    !d.split &&
    d.dueDate !== null &&
    d.dueDate < end &&
    (d.dueDate >= start || month === current);
  return {
    payable: debts.filter((d) => d.direction === "out" && counts(d)),
    receivable: debts.filter((d) => d.direction === "in" && counts(d)),
  };
}
