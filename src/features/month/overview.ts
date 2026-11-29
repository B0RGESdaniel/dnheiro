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
 * What the Restam hero says. Without a typed income and before any income arrives, the month's
 * free amount is meaningless (negative from day one), so the hero asks for the income instead.
 */
export type LeftState =
  | { kind: "no-income" }
  | { kind: "overcommitted"; short: number }
  | { kind: "over"; over: number; free: number }
  | { kind: "within"; left: number; free: number };

export function leftState(input: { incomeTyped: boolean; received: number; free: number; left: number }): LeftState {
  if (!input.incomeTyped && input.received <= 0) return { kind: "no-income" };
  // Fixos and Guardar alone already take more than the income.
  if (input.free < 0) return { kind: "overcommitted", short: -input.free };
  if (input.left < 0) return { kind: "over", over: -input.left, free: input.free };
  return { kind: "within", left: input.left, free: input.free };
}
