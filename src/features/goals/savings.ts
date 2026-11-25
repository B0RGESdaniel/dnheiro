import type { YearMonth } from "@/lib/dates";

export type SavingsStatus = "reached" | "overdue" | "active";

export type SavingsPace = {
  remaining: number;
  /** From the current month to the target one, both included (this month still counts). */
  monthsLeft: number;
  /** What to set aside per month to get there (rounded up); 0 when reached or overdue. */
  perMonth: number;
  status: SavingsStatus;
};

const monthIndex = (ym: YearMonth) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;

export function savingsPace(
  goal: { targetAmount: number; targetMonth: YearMonth; savedAmount: number },
  currentMonth: YearMonth,
): SavingsPace {
  const remaining = Math.max(0, goal.targetAmount - goal.savedAmount);
  const monthsLeft = Math.max(0, monthIndex(goal.targetMonth) - monthIndex(currentMonth) + 1);
  if (remaining === 0) return { remaining, monthsLeft, perMonth: 0, status: "reached" };
  if (monthsLeft === 0) return { remaining, monthsLeft, perMonth: 0, status: "overdue" };
  return { remaining, monthsLeft, perMonth: Math.ceil(remaining / monthsLeft), status: "active" };
}

export type Allocation = {
  invested: number;
  /** Sum set aside across goals. */
  allocated: number;
  /** Invested but not set aside (negative when goals claim more than there is). */
  free: number;
  overAllocated: boolean;
};

/** Goals' set-aside amounts against what is invested today. */
export function allocation(invested: number, savedAmounts: number[]): Allocation {
  const allocated = savedAmounts.reduce((sum, v) => sum + v, 0);
  return { invested, allocated, free: invested - allocated, overAllocated: allocated > invested };
}
