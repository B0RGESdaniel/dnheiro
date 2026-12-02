import type { IsoDate } from "@/lib/dates";
import { currentStatus, expectedDate, periodOf, shiftPeriod, type Period, type PeriodStatus, type Schedule } from "./schedule";

export type RecurringLike = Schedule & {
  id: string;
  /** Sum of the charges. */
  expectedAmount: number;
  charges: { id: string; expectedAmount: number }[];
  occurrences: { date: IsoDate; amount: number; period: Period; chargeId: string | null }[];
};

/** A charge's period with no occurrence after its window (matching's "missing"). */
export type MissingCharge = { expenseId: string; chargeId: string; period: Period; expected: IsoDate };

/** The current period's occurrences once every charge has one: the latest date, and the total. */
function paidInPeriod(item: RecurringLike, period: Period): { date: IsoDate; amount: number } | null {
  const inPeriod = item.occurrences.filter((o) => o.period === period);
  if (!item.charges.every((c) => inPeriod.some((o) => o.chargeId === c.id))) return null;
  return {
    date: inPeriod.reduce((latest, o) => (o.date > latest ? o.date : latest), inPeriod[0]!.date),
    amount: inPeriod.reduce((sum, o) => sum + o.amount, 0),
  };
}

/** Where an item stands this month; "skipped" when the user said this period had none. */
export type MonthStatus = Exclude<PeriodStatus, { kind: "ended" }> | { kind: "skipped" };

/** A late period and the charges missing in it (all of them, unless some came). */
export type LateEntry<T> = { item: T; period: Period; expected: IsoDate; amount: number; charges: { id: string; expectedAmount: number }[] };

export type RecurringOverview<T> = {
  /** Periods that came and went with nothing, oldest first. */
  late: LateEntry<T>[];
  /** Items due in the current month (monthly ones, yearly ones of this month), by expected date. */
  thisMonth: { item: T; status: MonthStatus }[];
  /** Yearly items due in another month, by their next date. */
  future: { item: T; next: IsoDate }[];
  ended: T[];
  /** Of this month's items: expected in all, already paid, still to pay. */
  expected: number;
  paid: number;
  remaining: number;
  lateAmount: number;
};

/**
 * Splits the recurring items into late periods, this month, future and ended, with this month's
 * totals. `missing` comes from matching, so a period still waiting for an answer in review is not late.
 */
export function recurringOverview<T extends RecurringLike>(
  items: T[],
  missing: MissingCharge[],
  skipped: ReadonlyMap<string, readonly Period[]>,
  today: IsoDate,
): RecurringOverview<T> {
  const month = today.slice(0, 7);
  const late = new Map<string, LateEntry<T>>();
  for (const m of missing) {
    const item = items.find((i) => i.id === m.expenseId);
    if (!item) continue;
    const key = `${m.expenseId}:${m.period}`;
    const charge = item.charges.find((c) => c.id === m.chargeId);
    if (!charge) continue;
    const entry = late.get(key) ?? { item, period: m.period, expected: m.expected, amount: 0, charges: [] };
    late.set(key, { ...entry, amount: entry.amount + charge.expectedAmount, charges: [...entry.charges, charge] });
  }
  const lateKeys = new Set(late.keys());

  const thisMonth: RecurringOverview<T>["thisMonth"] = [];
  const future: RecurringOverview<T>["future"] = [];
  const ended: T[] = [];
  for (const item of items) {
    if (item.endedAt && item.endedAt < today) {
      ended.push(item);
      continue;
    }
    const period = periodOf(item.cadence, today);
    const expected = expectedDate(item, period);
    if (expected.slice(0, 7) !== month) {
      const done = expected < today || paidInPeriod(item, period) || skipped.get(item.id)?.includes(period);
      future.push({ item, next: done ? expectedDate(item, shiftPeriod(item.cadence, period, 1)) : expected });
      continue;
    }
    if (lateKeys.has(`${item.id}:${period}`)) continue;
    const status = currentStatus(item, today, paidInPeriod(item, period));
    if (status.kind === "ended") ended.push(item);
    else thisMonth.push({ item, status: skipped.get(item.id)?.includes(period) && status.kind !== "paid" ? { kind: "skipped" } : status });
  }

  const due = thisMonth.filter((e) => e.status.kind !== "skipped");
  const paid = due.reduce((sum, e) => sum + (e.status.kind === "paid" ? -e.status.amount : 0), 0);
  const expected = due.reduce((sum, e) => sum + e.item.expectedAmount, 0);
  const lateList = [...late.values()].sort((a, b) => a.expected.localeCompare(b.expected));
  return {
    late: lateList,
    thisMonth: thisMonth.sort((a, b) => expectedDate(a.item, month).localeCompare(expectedDate(b.item, month))),
    future: future.sort((a, b) => a.next.localeCompare(b.next)),
    ended,
    expected,
    paid,
    remaining: due.reduce((sum, e) => sum + (e.status.kind === "paid" ? 0 : e.item.expectedAmount), 0),
    lateAmount: lateList.reduce((sum, e) => sum + e.amount, 0),
  };
}

export type TimelinePoint = { period: Period; state: "paid" | "late" | "skipped" | "open" | "current" | "future" };

/** Periods shown in the panel's timeline: the latest past ones, the current, and a few ahead. */
const TIMELINE_PAST = 11;
const TIMELINE_AHEAD = 2;

/** One point per period, from the start (or the last year) to a couple of periods ahead, never past the end. */
export function timeline(
  item: RecurringLike,
  late: ReadonlySet<Period>,
  skipped: readonly Period[],
  today: IsoDate,
): TimelinePoint[] {
  const current = periodOf(item.cadence, today);
  const first = periodOf(item.cadence, item.startDate);
  const from = [first, shiftPeriod(item.cadence, current, -TIMELINE_PAST)].sort().at(-1)!;
  const last = item.endedAt ? [periodOf(item.cadence, item.endedAt), shiftPeriod(item.cadence, current, TIMELINE_AHEAD)].sort()[0]! : shiftPeriod(item.cadence, current, TIMELINE_AHEAD);
  const points: TimelinePoint[] = [];
  for (let p = from; p <= last; p = shiftPeriod(item.cadence, p, 1)) {
    const state: TimelinePoint["state"] = paidInPeriod(item, p)
      ? "paid"
      : late.has(p)
        ? "late"
        : skipped.includes(p)
          ? "skipped"
          : p === current
            ? "current"
            : p > current
              ? "future"
              : "open";
    points.push({ period: p, state });
  }
  return points;
}

/** What the item cost per year (positive cents) and in how many periods, newest year first. */
export function yearTotals(occurrences: RecurringLike["occurrences"]): { year: string; amount: number; periods: number }[] {
  const years = new Map<string, { amount: number; periods: Set<Period> }>();
  for (const o of occurrences) {
    const year = o.period.slice(0, 4);
    const entry = years.get(year) ?? { amount: 0, periods: new Set<Period>() };
    entry.amount -= o.amount;
    entry.periods.add(o.period);
    years.set(year, entry);
  }
  return [...years]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([year, { amount, periods }]) => ({ year, amount, periods: periods.size }));
}
