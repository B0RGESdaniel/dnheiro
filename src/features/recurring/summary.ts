import type { IsoDate } from "@/lib/dates";
import { currentStatus, periodOf, type Cadence, type Direction, type PeriodStatus, type Schedule } from "./schedule";

export type RecurringLike = Schedule & {
  direction: Direction;
  /** Sum of the charges. */
  expectedAmount: number;
  charges: { id: string }[];
  occurrences: { date: IsoDate; amount: number; period: string; chargeId: string | null }[];
};

/** The current period's occurrences once every charge has one: the latest date, and the total. */
function paidInPeriod(item: RecurringLike, period: string): { date: IsoDate; amount: number } | null {
  const inPeriod = item.occurrences.filter((o) => o.period === period);
  if (!item.charges.every((c) => inPeriod.some((o) => o.chargeId === c.id))) return null;
  return {
    date: inPeriod.reduce((latest, o) => (o.date > latest ? o.date : latest), inPeriod[0]!.date),
    amount: inPeriod.reduce((sum, o) => sum + o.amount, 0),
  };
}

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

/** Each item's status in its current period (paid once all its charges are), and the totals shown on Recorrentes and the month page. */
export function summarizeRecurring<T extends RecurringLike>(list: T[], today: IsoDate): RecurringOverview<T> {
  const items = list.map((item) => ({ item, status: currentStatus(item, today, paidInPeriod(item, periodOf(item.cadence, today))) }));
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
