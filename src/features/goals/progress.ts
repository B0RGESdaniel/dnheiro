import type { InstallmentPlan } from "@/features/installments/installments";
import { expectedDate, periodOf, type Direction, type Period, type Schedule } from "@/features/recurring/schedule";
import type { YearMonth } from "@/lib/dates";

export type GoalKind = "cap" | "target";

/** Share of a cap at which it counts as close. */
export const NEAR_SHARE = 0.8;

export type GoalStatus =
  /** Cap: already spent past it. */
  | "over"
  /** Cap: spent plus what's committed for the month passes it. */
  | "will-exceed"
  | "near"
  | "ok"
  /** Target: already brought in. */
  | "reached"
  | "pending";

export type GoalProgress = {
  kind: GoalKind;
  amount: number;
  /** Spent (cap) or brought in (target) so far: the category's net, positive cents. */
  actual: number;
  /** Cap, current month only: still to fall in it (installments, fixed expenses). */
  committed: number;
  status: GoalStatus;
  /** Cap: left after spent and committed (negative when past it). Target: still missing. */
  remaining: number;
};

/**
 * Where a category stands against its monthly goal. `net` is the category's month net
 * (inflow + outflow), so a refund lowers the spending, as on the month page.
 */
export function goalProgress(goal: { kind: GoalKind; amount: number }, net: number, committed = 0): GoalProgress {
  if (goal.kind === "target") {
    const actual = Math.max(0, net);
    return {
      kind: "target",
      amount: goal.amount,
      actual,
      committed: 0,
      status: actual >= goal.amount ? "reached" : "pending",
      remaining: Math.max(0, goal.amount - actual),
    };
  }
  const actual = Math.max(0, -net);
  const projected = actual + committed;
  const status: GoalStatus =
    actual > goal.amount
      ? "over"
      : projected > goal.amount
        ? "will-exceed"
        : projected >= goal.amount * NEAR_SHARE
          ? "near"
          : "ok";
  return { kind: "cap", amount: goal.amount, actual, committed, status, remaining: goal.amount - projected };
}

export type CommittedParts = { installments: number; fixed: number };

export type CommittedRecurring = Schedule & {
  direction: Direction;
  expectedAmount: number;
  categoryId: string | null;
  /** Periods that already have an occurrence, or that the user skipped. */
  settledPeriods: ReadonlySet<Period>;
};

/**
 * What is still to fall in each category this month: installments not imported yet whose
 * date (purchase + n − 1 months) is in it, and fixed expenses expected in it and not paid.
 */
export function committedByCategory(input: {
  month: YearMonth;
  installments: Pick<InstallmentPlan, "categoryId" | "amount" | "upcoming">[];
  recurring: CommittedRecurring[];
}): Map<string, CommittedParts> {
  const totals = new Map<string, CommittedParts>();
  const add = (categoryId: string, key: keyof CommittedParts, amount: number) => {
    const parts = totals.get(categoryId) ?? { installments: 0, fixed: 0 };
    parts[key] += amount;
    totals.set(categoryId, parts);
  };

  for (const plan of input.installments) {
    if (!plan.categoryId) continue;
    for (const { date } of plan.upcoming) if (date.slice(0, 7) === input.month) add(plan.categoryId, "installments", plan.amount);
  }

  for (const item of input.recurring) {
    if (item.direction !== "out" || !item.categoryId) continue;
    const period = periodOf(item.cadence, `${input.month}-01`);
    const expected = expectedDate(item, period);
    if (expected.slice(0, 7) !== input.month || item.settledPeriods.has(period)) continue;
    if (expected < item.startDate || (item.endedAt && expected > item.endedAt)) continue;
    add(item.categoryId, "fixed", item.expectedAmount);
  }
  return totals;
}
