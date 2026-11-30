import type { IsoDate } from "@/lib/dates";

/** Next date (from today on) that falls on `day`, clamped to the month's length. */
export function nextOnDayOfMonth(today: IsoDate, day: number): IsoDate {
  const pick = (year: number, month: number) => {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const thisMonth = pick(year, month);
  if (thisMonth >= today) return thisMonth;
  return month === 12 ? pick(year + 1, 1) : pick(year, month + 1);
}

export type UnpaidBill = { id: string; dueDate: IsoDate; owed: number; overdue: boolean };

/**
 * What the Restam hero says. Without a salary set and before any income arrives, the month's
 * free amount is meaningless (negative from day one), so the hero asks for the income instead.
 * `short` is a month that has less for the day-to-day than the spending target.
 */
export type LeftState =
  | { kind: "no-income" }
  | { kind: "overcommitted"; short: number }
  | { kind: "over"; over: number; free: number }
  | { kind: "short"; left: number; free: number; missing: number }
  | { kind: "within"; left: number; free: number };

export function leftState(input: { salarySet: boolean; received: number; free: number; left: number; target: number }): LeftState {
  if (!input.salarySet && input.received <= 0) return { kind: "no-income" };
  // Fixos alone already take more than the income.
  if (input.free < 0) return { kind: "overcommitted", short: -input.free };
  if (input.left < 0) return { kind: "over", over: -input.left, free: input.free };
  if (input.free < input.target) return { kind: "short", left: input.left, free: input.free, missing: input.target - input.free };
  return { kind: "within", left: input.left, free: input.free };
}

/** How far past the average the bar's end sits when the month is still below it. */
const AVERAGE_HEADROOM = 1.25;

/**
 * A category's bar on the Início, in % of the track. A cap is the track's end; without one the
 * average is a tick, and the bar runs past it when the month already spent more than usual.
 * With neither, the bar is relative to the biggest spending shown (`max`).
 */
export function categoryBar(row: { spent: number; cap: number | null; average: number }, max: number): { fill: number; tick: number | null; over: boolean } {
  if (row.cap !== null) {
    return { fill: row.cap > 0 ? Math.min(100, (row.spent / row.cap) * 100) : 100, tick: null, over: row.spent > row.cap };
  }
  if (row.average > 0) {
    const scale = Math.max(row.spent, row.average * AVERAGE_HEADROOM);
    return { fill: (row.spent / scale) * 100, tick: (row.average / scale) * 100, over: false };
  }
  return { fill: max > 0 ? (row.spent / max) * 100 : 0, tick: null, over: false };
}
