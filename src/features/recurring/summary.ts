import type { IsoDate } from "@/lib/dates";
import { currentStatus, periodOf, type Cadence, type Direction, type PeriodStatus, type Schedule } from "./schedule";

export type RecurringLike = Schedule & {
  direction: Direction;
  expectedAmount: number;
  occurrences: { date: IsoDate; amount: number; period: string }[];
};

export type RecurringOverview<T> = {
  items: { item: T; status: PeriodStatus }[];
  /** Expected amount of active monthly expenses (outflows; income is apart, below). */
  monthlyTotal: number;
  monthlyCount: number;
  /** Of those, not paid yet in the current month (late ones included). */
  stillDue: number;
  lateCount: number;
  /** Active yearly expenses, kept apart from the monthly total. */
  yearlyTotal: number;
  yearlyCount: number;
  /** Active monthly income (salary), and how much of it hasn't arrived this month. */
  incomeMonthlyTotal: number;
  incomeMonthlyCount: number;
  incomeStillDue: number;
};

/** Each expense's status in its current period, and the totals shown on Fixos and the month page. */
export function summarizeRecurring<T extends RecurringLike>(list: T[], today: IsoDate): RecurringOverview<T> {
  const items = list.map((item) => {
    const paid = item.occurrences.find((o) => o.period === periodOf(item.cadence, today));
    return { item, status: currentStatus(item, today, paid ? { date: paid.date, amount: paid.amount } : null) };
  });
  const active = (cadence: Cadence, direction: Direction) =>
    items.filter((i) => i.item.cadence === cadence && i.item.direction === direction && i.status.kind !== "ended");
  const monthly = active("monthly", "out");
  const yearly = active("yearly", "out");
  const income = active("monthly", "in");
  const sum = (xs: typeof items) => xs.reduce((s, { item }) => s + item.expectedAmount, 0);
  return {
    items,
    monthlyTotal: sum(monthly),
    monthlyCount: monthly.length,
    stillDue: sum(monthly.filter((i) => i.status.kind !== "paid")),
    lateCount: monthly.filter((i) => i.status.kind === "late").length,
    yearlyTotal: sum(yearly),
    yearlyCount: yearly.length,
    incomeMonthlyTotal: sum(income),
    incomeMonthlyCount: income.length,
    incomeStillDue: sum(income.filter((i) => i.status.kind !== "paid")),
  };
}
