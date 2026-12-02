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
