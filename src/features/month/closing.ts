import type { IsoDate, YearMonth } from "@/lib/dates";

/** The month that ended shows on Início through this day of the new one, unless dismissed. */
export const CLOSING_DAYS = 7;
/** Holds the month whose closing was dismissed. */
export const CLOSING_COOKIE = "closing-dismissed";

const MAX_SURPRISES = 3;
/** A category without a cap stands out from this many times its average... */
const SURPRISE_RATIO = 2;
/** ...and only when that is at least this much above it (R$ 50), so small categories don't fill the list. */
const SURPRISE_MIN = 5000;

export function showClosing(today: IsoDate, previous: YearMonth, dismissed: string | undefined): boolean {
  return Number(today.slice(8, 10)) <= CLOSING_DAYS && dismissed !== previous;
}

type CategoryInMonth = { categoryId: string; parentId: string | null; name: string; color: string; spent: number; cap: number | null; average: number };

export type Surprise = { categoryId: string; name: string; color: string; spent: number } & (
  | { kind: "over-cap"; cap: number; over: number }
  | { kind: "above-average"; average: number; ratio: number }
);

/**
 * What stood out in the month: categories past their cap (the biggest excess first), then
 * top-level categories without a cap that spent at least twice their average. At most three.
 */
export function closingSurprises(categories: readonly CategoryInMonth[]): Surprise[] {
  const overCap = categories
    .filter((c) => c.cap !== null && c.spent > c.cap)
    .sort((a, b) => b.spent - b.cap! - (a.spent - a.cap!))
    .map((c): Surprise => ({ categoryId: c.categoryId, name: c.name, color: c.color, spent: c.spent, kind: "over-cap", cap: c.cap!, over: c.spent - c.cap! }));
  const aboveAverage = categories
    .filter((c) => c.parentId === null && c.cap === null && c.average > 0 && c.spent >= c.average * SURPRISE_RATIO && c.spent - c.average >= SURPRISE_MIN)
    .sort((a, b) => b.spent - b.average - (a.spent - a.average))
    .map((c): Surprise => ({ categoryId: c.categoryId, name: c.name, color: c.color, spent: c.spent, kind: "above-average", average: c.average, ratio: c.spent / c.average }));
  return [...overCap, ...aboveAverage].slice(0, MAX_SURPRISES);
}

type FundInClosing = { id: string; name: string; color: string; deposited: number; asked: number };

export type ClosingFund = FundInClosing & { /** What the deadline asked and was not deposited. */ short: number };

/** The funds that moved or were asked for something in the month, the ones asking first. */
export function closingFunds(funds: readonly FundInClosing[]): ClosingFund[] {
  return funds
    .filter((f) => f.deposited !== 0 || f.asked > 0)
    .map((f) => ({ ...f, short: Math.max(0, f.asked - Math.max(0, f.deposited)) }))
    .sort((a, b) => Number(b.asked > 0) - Number(a.asked > 0));
}
