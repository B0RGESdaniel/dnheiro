import type { YearMonth } from "@/lib/dates";

/** "open": no deadline, so no monthly pace. */
export type SavingsStatus = "reached" | "overdue" | "active" | "open";

export type SavingsPace = {
  remaining: number;
  /** From the current month to the target one, both included (this month still counts); null without a deadline. */
  monthsLeft: number | null;
  /** What to set aside per month to get there (rounded up); 0 when reached, overdue or open. */
  perMonth: number;
  status: SavingsStatus;
};

const monthIndex = (ym: YearMonth) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;

export function savingsPace(
  goal: { targetAmount: number; targetMonth: YearMonth | null; savedAmount: number },
  currentMonth: YearMonth,
): SavingsPace {
  const remaining = Math.max(0, goal.targetAmount - goal.savedAmount);
  if (goal.targetMonth === null) {
    return { remaining, monthsLeft: null, perMonth: 0, status: remaining === 0 ? "reached" : "open" };
  }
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

/** Pots' set-aside amounts against what is invested today. */
export function allocation(invested: number, savedAmounts: number[]): Allocation {
  const allocated = savedAmounts.reduce((sum, v) => sum + v, 0);
  return { invested, allocated, free: invested - allocated, overAllocated: allocated > invested };
}

/** What is in a pot: the balance of each investment linked to it plus what the user keeps by hand. */
export function potBalance(manualAmount: number, linkedBalances: number[]): number {
  return linkedBalances.reduce((sum, v) => sum + v, manualAmount);
}

/**
 * Progress of a pot counts what is in it plus what the project already spent: withdrawing from
 * the pot to pay for the project doesn't set it back. Spent is the project's net outflow.
 */
export function potGathered(balance: number, projectNet: number): { spent: number; gathered: number } {
  const spent = Math.max(0, -projectNet);
  return { spent, gathered: balance + spent };
}

/**
 * Investments the Inbox asks a project's pot for: fixed income (caixinhas, CDBs) still holding money and
 * never decided. Fully withdrawn ones are history, not worth a question.
 */
export function undecidedInvestments<T extends { id: string; type: string; balance: number }>(
  investments: T[],
  decidedIds: Set<string>,
): T[] {
  return investments.filter((i) => i.type === "FIXED_INCOME" && i.balance > 0 && !decidedIds.has(i.id));
}

/** Short name for an investment: "CDB 115% do CDI" instead of the issuer's full legal name. */
export function investmentLabel(i: { name: string; rate: number | null; rateType: string | null }): string {
  const name = (i.name.split(" - ")[0] ?? i.name).trim();
  if (i.rate === null || !i.rateType) return name;
  const rate = i.rate.toLocaleString("pt-BR");
  return i.rateType === "CDI" ? `${name} ${rate}% do CDI` : `${name} ${rate}% ${i.rateType}`;
}
