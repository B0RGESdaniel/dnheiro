import type { IsoDate } from "@/lib/dates";

export type Cadence = "monthly" | "yearly";

/** Outflow (expense) or inflow (income). */
export type Direction = "out" | "in";

/** Whether a transaction of this amount can be an occurrence of a fixed of this direction. */
export function hasDirection(amount: number, direction: Direction): boolean {
  return direction === "out" ? amount < 0 : amount > 0;
}

/** "2026-11" for monthly expenses, "2026" for yearly ones. */
export type Period = string;

export type Schedule = {
  cadence: Cadence;
  day: number;
  /** Yearly only. */
  month: number | null;
  windowDays: number;
  startDate: IsoDate;
  endedAt: IsoDate | null;
};

const pad = (n: number) => String(n).padStart(2, "0");

function lastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function periodOf(cadence: Cadence, date: IsoDate): Period {
  return cadence === "monthly" ? date.slice(0, 7) : date.slice(0, 4);
}

export function shiftPeriod(cadence: Cadence, period: Period, by: number): Period {
  if (cadence === "yearly") return String(Number(period) + by);
  const index = Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7)) - 1 + by;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** The day the payment is expected in a period; day 31 falls on the month's last day. */
export function expectedDate(schedule: Pick<Schedule, "cadence" | "day" | "month">, period: Period): IsoDate {
  const year = Number(period.slice(0, 4));
  const month = schedule.cadence === "monthly" ? Number(period.slice(5, 7)) : (schedule.month ?? 1);
  return `${year}-${pad(month)}-${pad(Math.min(schedule.day, lastDay(year, month)))}`;
}

/**
 * Periods whose payment is due by today: from the one containing the start date (if its
 * window reaches it) until the latest one already open, never past the end date.
 */
export function duePeriods(schedule: Schedule, today: IsoDate): Period[] {
  const periods: Period[] = [];
  const last = periodOf(schedule.cadence, today);
  for (let p = periodOf(schedule.cadence, schedule.startDate); p <= last; p = shiftPeriod(schedule.cadence, p, 1)) {
    const expected = expectedDate(schedule, p);
    if (daysBetween(schedule.startDate, expected) + schedule.windowDays < 0) continue;
    if (schedule.endedAt && expected > schedule.endedAt) break;
    if (daysBetween(today, expected) - schedule.windowDays > 0) break;
    periods.push(p);
  }
  return periods;
}

/** The period whose expected date is closest to `date` (for linking by hand). */
export function nearestPeriod(schedule: Pick<Schedule, "cadence" | "day" | "month">, date: IsoDate): Period {
  const own = periodOf(schedule.cadence, date);
  const options = [shiftPeriod(schedule.cadence, own, -1), own, shiftPeriod(schedule.cadence, own, 1)];
  return options.reduce((best, p) =>
    Math.abs(daysBetween(date, expectedDate(schedule, p))) < Math.abs(daysBetween(date, expectedDate(schedule, best)))
      ? p
      : best,
  );
}

export type PeriodStatus =
  | { kind: "paid"; date: IsoDate; amount: number }
  | { kind: "upcoming"; expected: IsoDate }
  | { kind: "due"; expected: IsoDate }
  | { kind: "late"; expected: IsoDate }
  | { kind: "ended" };

/** Where the current period stands: paid, still ahead, within its window, or late. */
export function currentStatus(
  schedule: Schedule,
  today: IsoDate,
  paid: { date: IsoDate; amount: number } | null,
): PeriodStatus {
  if (paid) return { kind: "paid", ...paid };
  const expected = expectedDate(schedule, periodOf(schedule.cadence, today));
  if (schedule.endedAt && expected > schedule.endedAt) return { kind: "ended" };
  const offset = daysBetween(expected, today);
  if (offset < -schedule.windowDays) return { kind: "upcoming", expected };
  if (offset <= schedule.windowDays) return { kind: "due", expected };
  return { kind: "late", expected };
}

export function amountMatches(amount: number, expected: number, tolerancePct: number): boolean {
  return Math.abs(Math.abs(amount) - expected) <= Math.round((expected * tolerancePct) / 100);
}
