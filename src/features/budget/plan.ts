/** One fixed item of the month (recurring, installment, planned expense), positive cents. */
export type FixedItem = { expected: number; actual: number };

export type MonthPlan = {
  /** The expected income, or what came in when it was more. */
  income: number;
  /** Fixed items, each at the larger of what was expected and what was charged. */
  fixed: number;
  /** The funds' monthly amounts. */
  save: number;
  /** Income − fixed − save: what the month has for day-to-day spending. */
  free: number;
  /** Day-to-day spending so far (positive cents). */
  spent: number;
  /** Free − spent; negative when past it. */
  left: number;
};

/**
 * The month's plan: income pays the fixed items first (reserved from day one, charged or not),
 * then the funds; what is left is free, and day-to-day spending takes from it. A fixed item
 * charged above its estimate counts at the charge, never twice.
 */
export function monthPlan(input: {
  expectedIncome: number;
  receivedIncome: number;
  fixed: readonly FixedItem[];
  save: number;
  spent: number;
}): MonthPlan {
  const income = Math.max(input.expectedIncome, input.receivedIncome);
  const fixed = input.fixed.reduce((sum, item) => sum + Math.max(item.expected, item.actual), 0);
  const free = income - fixed - input.save;
  return { income, fixed, save: input.save, free, spent: input.spent, left: free - input.spent };
}

/**
 * What the month really kept: inflows minus outflows by accrual, transfers out. What was paid
 * with a fund's money is left out on both sides of the comparison: it was saved before.
 */
export function monthSaved(transactions: readonly { amount: number; isTransfer: boolean; paidByFundId: string | null }[]): number {
  return transactions.reduce((sum, t) => (t.isTransfer || t.paidByFundId ? sum : sum + t.amount), 0);
}
