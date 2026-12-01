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
 * What the Restam says. Without a salary set and before any income arrives, the month's money is
 * meaningless (negative from day one), so it asks for the income instead. `short` is a month that
 * has less for the day-to-day than the spending target; `budget` is what the day-to-day can take.
 */
export type LeftState =
  | { kind: "no-income" }
  | { kind: "overcommitted"; short: number }
  | { kind: "over"; over: number; budget: number }
  | { kind: "short"; left: number; budget: number; missing: number }
  | { kind: "within"; left: number; budget: number };

export type DayToDay = {
  state: LeftState;
  /** The target, or what the month has after the fixed items when that is less. */
  budget: number;
  /** What could be set aside without touching the target (Cabe guardar, never below zero). */
  fits: number;
  /** Deposits past what fit: they came out of the month's money. */
  overSaved: number;
  /** What the month ends with, with the deposits and the spending so far. */
  closes: number;
};

/**
 * The month's day-to-day money as Renda − Fixos − Gasto alvo = Cabe guardar reads: the spending
 * target is the budget (capped by what the month has once the fixed items are paid), and saving
 * stands beside it instead of being taken first. Depositing more than fits shows as `overSaved`,
 * with what the month really `closes` with, rather than as spending past the budget.
 */
export function dayToDay(input: {
  salarySet: boolean;
  received: number;
  carry: number;
  income: number;
  fixed: number;
  target: number;
  spent: number;
  /** Net deposits into the funds in the month. */
  saved: number;
}): DayToDay {
  const available = input.carry + input.income - input.fixed;
  const budget = Math.max(0, Math.min(input.target, available));
  const left = budget - input.spent;
  const fits = Math.max(0, available - input.target);
  const numbers = { budget, fits, overSaved: Math.max(0, input.saved - fits), closes: available - input.saved - input.spent };
  const state: LeftState =
    !input.salarySet && input.received <= 0
      ? { kind: "no-income" }
      : available < 0
        ? // Fixos alone already take more than the month has.
          { kind: "overcommitted", short: -available }
        : left < 0
          ? { kind: "over", over: -left, budget }
          : available < input.target
            ? { kind: "short", left, budget, missing: input.target - available }
            : { kind: "within", left, budget };
  return { state, ...numbers };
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
