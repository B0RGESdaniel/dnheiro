import type { InstallmentPlan } from "@/features/installments/installments";
import { expectedDate, periodOf, type Direction, type Period, type Schedule } from "@/features/recurring/schedule";
import type { YearMonth } from "@/lib/dates";

/** Share of a cap at which it counts as close. */
export const NEAR_SHARE = 0.8;

export type CapStatus =
  /** Already spent past it. */
  | "over"
  /** Spent plus what's still committed for the month passes it. */
  | "will-exceed"
  | "near"
  | "ok";

export type CapProgress = {
  cap: number;
  /** Spent so far: the category's net outflow, positive cents. */
  actual: number;
  /** Still to fall in the month (installments, fixed expenses). */
  committed: number;
  status: CapStatus;
  /** Left after spent and committed (negative when past it). */
  remaining: number;
};

/**
 * Where a category stands against its cap. `net` is the category's month net (inflow +
 * outflow), so a refund lowers the spending, as on the month page.
 */
export function capProgress(cap: number, net: number, committed = 0): CapProgress {
  const actual = Math.max(0, -net);
  const projected = actual + committed;
  const status: CapStatus =
    actual > cap ? "over" : projected > cap ? "will-exceed" : projected >= cap * NEAR_SHARE ? "near" : "ok";
  return { cap, actual, committed, status, remaining: cap - projected };
}

export type CommittedParts = { installments: number; fixed: number };

export type CommittedRecurring = Schedule & {
  direction: Direction;
  /** bill, subscription, membership, other. */
  kind?: string;
  expectedAmount: number;
  categoryId: string | null;
  /** Periods that already have an occurrence, or that the user skipped. */
  settledPeriods: ReadonlySet<Period>;
};

/** Whether the fixed item's period that contains `month` is expected in it and still open. */
export function isOpenInMonth(item: Omit<CommittedRecurring, "direction" | "expectedAmount" | "categoryId">, month: YearMonth): boolean {
  const period = periodOf(item.cadence, `${month}-01`);
  const expected = expectedDate(item, period);
  if (expected.slice(0, 7) !== month || item.settledPeriods.has(period)) return false;
  return expected >= item.startDate && !(item.endedAt && expected > item.endedAt);
}

/**
 * What is still to fall in each category in the month: installments not imported yet whose
 * date (purchase + n − 1 months) is in it, and fixed expenses expected in it and not paid.
 * Uncategorized ones are under `null`.
 */
export function committedByCategory(input: {
  month: YearMonth;
  installments: Pick<InstallmentPlan, "categoryId" | "amount" | "upcoming">[];
  recurring: CommittedRecurring[];
}): Map<string | null, CommittedParts> {
  const totals = new Map<string | null, CommittedParts>();
  const add = (categoryId: string | null, key: keyof CommittedParts, amount: number) => {
    const parts = totals.get(categoryId) ?? { installments: 0, fixed: 0 };
    parts[key] += amount;
    totals.set(categoryId, parts);
  };

  for (const plan of input.installments) {
    for (const { date } of plan.upcoming) if (date.slice(0, 7) === input.month) add(plan.categoryId, "installments", plan.amount);
  }

  for (const item of input.recurring) {
    if (item.direction === "out" && isOpenInMonth(item, input.month)) add(item.categoryId, "fixed", item.expectedAmount);
  }
  return totals;
}

/** Recurring outflows expected in the month and not paid yet, by recurring kind. */
export function openRecurringByKind(month: YearMonth, recurring: readonly CommittedRecurring[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const item of recurring) {
    if (item.direction !== "out" || !isOpenInMonth(item, month)) continue;
    const kind = item.kind ?? "other";
    totals.set(kind, (totals.get(kind) ?? 0) + item.expectedAmount);
  }
  return totals;
}
