import type { YearMonth } from "@/lib/dates";

/** "open": no deadline, so no monthly pace. */
export type SavingsStatus = "reached" | "overdue" | "active" | "open";

export type SavingsPace = {
  remaining: number;
  /** From the current month to the target one, both included (this month still counts); null without a deadline. */
  monthsLeft: number | null;
  /** What to set aside per month to get there (rounded up); 0 when reached, overdue or open. */
  perMonth: number;
  /** Same, counting the assumed yield on what is in it and on each deposit; equals perMonth without yield. */
  perMonthWithYield: number;
  status: SavingsStatus;
};

const monthIndex = (ym: YearMonth) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;

/**
 * Monthly deposit to reach the target by the deadline. With yield (rate per month, e.g. 0.01) the
 * balance grows until the deadline and each deposit earns from the month after it's made; what the
 * project already spent counts as gathered but no longer earns.
 */
export function savingsPace(
  goal: { targetAmount: number; targetMonth: YearMonth | null; balance: number; spent?: number },
  currentMonth: YearMonth,
  monthlyRate = 0,
): SavingsPace {
  const spent = goal.spent ?? 0;
  const remaining = Math.max(0, goal.targetAmount - goal.balance - spent);
  if (goal.targetMonth === null) {
    return { remaining, monthsLeft: null, perMonth: 0, perMonthWithYield: 0, status: remaining === 0 ? "reached" : "open" };
  }
  const monthsLeft = Math.max(0, monthIndex(goal.targetMonth) - monthIndex(currentMonth) + 1);
  if (remaining === 0) return { remaining, monthsLeft, perMonth: 0, perMonthWithYield: 0, status: "reached" };
  if (monthsLeft === 0) return { remaining, monthsLeft, perMonth: 0, perMonthWithYield: 0, status: "overdue" };
  const perMonth = Math.ceil(remaining / monthsLeft);
  if (monthlyRate <= 0) return { remaining, monthsLeft, perMonth, perMonthWithYield: perMonth, status: "active" };
  const growth = (1 + monthlyRate) ** monthsLeft;
  const missing = goal.targetAmount - spent - goal.balance * growth;
  const perMonthWithYield = missing <= 0 ? 0 : Math.ceil((missing * monthlyRate) / (growth - 1));
  return { remaining, monthsLeft, perMonth, perMonthWithYield, status: "active" };
}

/** The part of an investment's balance that belongs to a reserve. */
export function allocatedValue(balance: number, shareBp: number): number {
  return Math.round((balance * shareBp) / 10000);
}

/** What is in a reserve: its share of each allocated investment plus what the user keeps by hand. */
export function reserveBalance(manualAmount: number, allocations: { balance: number; shareBp: number }[]): number {
  return allocations.reduce((sum, a) => sum + allocatedValue(a.balance, a.shareBp), manualAmount);
}

/**
 * Progress counts what is in the reserve plus what its project already spent: withdrawing to pay
 * for the trip doesn't set it back. Spent is the project's net outflow.
 */
export function reserveGathered(balance: number, projectNet: number): { spent: number; gathered: number } {
  const spent = Math.max(0, -projectNet);
  return { spent, gathered: balance + spent };
}

/** Whether giving `shareBp` of an investment to a reserve keeps its shares at 100% or less. */
export function shareFits(otherSharesBp: number[], shareBp: number): boolean {
  return shareBp >= 1 && otherSharesBp.reduce((sum, v) => sum + v, shareBp) <= 10000;
}

/**
 * Investments the Inbox asks a reserve for: fixed income (caixinhas, CDBs) still holding money and
 * never decided (no allocation, not dismissed). Fully withdrawn ones are history, not worth a question.
 */
export function undecidedInvestments<T extends { id: string; type: string; balance: number }>(
  investments: T[],
  decidedIds: Set<string>,
): T[] {
  return investments.filter((i) => i.type === "FIXED_INCOME" && i.balance > 0 && !decidedIds.has(i.id));
}

/** Milestones to record as reached now: not reached yet and covered by what was gathered. */
export function milestonesReached<T extends { id: string; amount: number; reachedOn: string | null }>(
  milestones: T[],
  gathered: number,
): string[] {
  return milestones.filter((m) => m.reachedOn === null && m.amount <= gathered).map((m) => m.id);
}

/** The next step to reach: the smallest unreached milestone below the target, else the target itself. */
export function nextStep(milestones: { amount: number; reachedOn: string | null }[], targetAmount: number): number {
  const steps = milestones.filter((m) => m.reachedOn === null && m.amount < targetAmount).map((m) => m.amount);
  return steps.length > 0 ? Math.min(...steps) : targetAmount;
}

/** How many months of average spending a balance covers, one decimal; null without spending history. */
export function coverageMonths(balance: number, averageMonthlyExpense: number): number | null {
  if (averageMonthlyExpense <= 0) return null;
  return Math.floor((balance / averageMonthlyExpense) * 10) / 10;
}

/** Business days in a year, the CDI's basis. */
const BUSINESS_DAYS = 252;

/**
 * Expected monthly yield of an asset from its contracted rate (no income tax): X% of the CDI (or
 * SELIC, close to it) applies X% of the daily CDI; a fixed rate (PRE) is the annual rate itself.
 * Null when it can't be estimated (IPCA+, stocks, no rate).
 */
export function assetMonthlyRate(asset: { rate: number | null; rateType: string | null }, cdiAnnual: number | null): number | null {
  if (asset.rate === null || !asset.rateType) return null;
  const type = asset.rateType.toUpperCase();
  let annual: number;
  if (type === "CDI" || type === "SELIC") {
    if (cdiAnnual === null) return null;
    const daily = ((1 + cdiAnnual) ** (1 / BUSINESS_DAYS) - 1) * (asset.rate / 100);
    annual = (1 + daily) ** BUSINESS_DAYS - 1;
  } else if (type === "PRE" || type === "PREFIXADO") {
    annual = asset.rate / 100;
  } else {
    return null;
  }
  return (1 + annual) ** (1 / 12) - 1;
}

/**
 * A reserve's expected monthly yield: its assets' rates weighted by the value allocated to it. What is
 * kept by hand and assets without an estimate count as not yielding; nothing allocated = no yield.
 */
export function reserveMonthlyRate(
  allocated: { value: number; rate: number | null; rateType: string | null }[],
  savedManual: number,
  cdiAnnual: number | null,
): number {
  const total = allocated.reduce((sum, a) => sum + a.value, savedManual);
  if (total <= 0) return 0;
  return allocated.reduce((sum, a) => sum + (assetMonthlyRate(a, cdiAnnual) ?? 0) * a.value, 0) / total;
}
