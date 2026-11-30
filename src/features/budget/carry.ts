import { shiftYearMonth, type YearMonth } from "@/lib/dates";

/**
 * Free cash when `month` started: the checking balances minus what the cards owe (purchases
 * already counted as spending), with every movement since the month's start undone.
 * `movedSince` sums every movement of those accounts, transfers included: between own accounts
 * and paying a bill the two sides cancel out, and money sent to investments really left.
 */
export function openingCash(input: { cash: number; cardDebt: number; movedSince: number }): number {
  return input.cash - input.cardDebt - input.movedSince;
}

/** Where a month's carried amount comes from. */
export type CarrySource = "actual" | "projected";

/**
 * What a month brings from the one before: the real free cash at its start for the current
 * month and earlier ones; for the next month, what the current one has left today; nothing
 * further ahead (a month without spending yet would carry its whole free amount).
 */
export function carrySource(month: YearMonth, current: YearMonth): CarrySource | null {
  if (month <= current) return "actual";
  if (month === shiftYearMonth(current, 1)) return "projected";
  return null;
}
