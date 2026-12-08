import { addDays, addMonths, type IsoDate } from "@/lib/dates";

/** With no sign of the next installment this long after its date, the purchase is over (paid off early, refunded). */
export const STALE_DAYS = 40;

export type InstallmentTransaction = {
  accountId: string;
  date: IsoDate;
  amount: number;
  description: string;
  normalizedDescription: string;
  categoryId: string | null;
  installmentNumber: number;
  installmentTotal: number;
  /** Already on a closed bill (else it is in the open one). */
  billed: boolean;
};

export type InstallmentPlan = {
  /** account · description · installments · purchase month. */
  key: string;
  accountId: string;
  description: string;
  normalizedDescription: string;
  categoryId: string | null;
  total: number;
  /** Highest installment seen so far. */
  lastNumber: number;
  /** Of the latest installment (positive cents); the remaining ones are expected at it. */
  amount: number;
  purchaseDate: IsoDate;
  /** Whether the latest installment is on a closed bill: the next one then lands on the open bill. */
  lastBilled: boolean;
  /** Installments not seen yet, with the date each counts in (purchase + n − 1 months). */
  upcoming: { number: number; date: IsoDate }[];
  remainingAmount: number;
};

/**
 * Card purchases still being paid in installments, derived from the installments already
 * imported: grouped by card, normalized description, installment count and purchase month
 * (installment n is dated purchase + n − 1 months). Purchases fully seen, or whose next
 * installment is long overdue, are left out.
 */
export function activeInstallmentPlans(transactions: InstallmentTransaction[], today: IsoDate): InstallmentPlan[] {
  const latest = new Map<string, InstallmentTransaction>();
  for (const t of transactions) {
    if (t.installmentTotal < 2 || t.installmentNumber < 1 || t.installmentNumber > t.installmentTotal) continue;
    const purchaseMonth = addMonths(t.date, -(t.installmentNumber - 1)).slice(0, 7);
    const key = [t.accountId, t.normalizedDescription, t.installmentTotal, purchaseMonth].join("·");
    const seen = latest.get(key);
    if (!seen || t.installmentNumber > seen.installmentNumber) latest.set(key, t);
  }

  const plans: InstallmentPlan[] = [];
  for (const [key, t] of latest) {
    if (t.installmentNumber >= t.installmentTotal) continue;
    const purchaseDate = addMonths(t.date, -(t.installmentNumber - 1));
    const upcoming = Array.from({ length: t.installmentTotal - t.installmentNumber }, (_, i) => {
      const number = t.installmentNumber + i + 1;
      return { number, date: addMonths(purchaseDate, number - 1) };
    });
    if (upcoming[0]!.date < addDays(today, -STALE_DAYS)) continue;
    const amount = Math.abs(t.amount);
    plans.push({
      key,
      accountId: t.accountId,
      description: t.description,
      normalizedDescription: t.normalizedDescription,
      categoryId: t.categoryId,
      total: t.installmentTotal,
      lastNumber: t.installmentNumber,
      amount,
      purchaseDate,
      lastBilled: t.billed,
      upcoming,
      remainingAmount: amount * upcoming.length,
    });
  }
  return plans.sort((a, b) => b.remainingAmount - a.remainingAmount);
}

/**
 * Installment amounts per billing cycle, cycle 0 being the open bill: the next installment
 * goes on the open bill when the latest one is already billed, else on the following one,
 * then one per cycle. Beyond `cycleCount` they are dropped.
 */
export function installmentsByCycle(plans: Pick<InstallmentPlan, "amount" | "lastBilled" | "upcoming">[], cycleCount: number): number[] {
  const totals = Array.from({ length: cycleCount }, () => 0);
  for (const plan of plans) {
    const first = plan.lastBilled ? 0 : 1;
    plan.upcoming.forEach((_, i) => {
      if (first + i < cycleCount) totals[first + i]! += plan.amount;
    });
  }
  return totals;
}

/** Across the active plans: this month's installments, what's already paid, and what's still to pay. */
export function installmentProgress(plans: Pick<InstallmentPlan, "amount" | "lastNumber" | "remainingAmount">[]): {
  monthly: number;
  paid: number;
  remaining: number;
} {
  let monthly = 0;
  let paid = 0;
  let remaining = 0;
  for (const plan of plans) {
    monthly += plan.amount;
    paid += plan.amount * plan.lastNumber;
    remaining += plan.remainingAmount;
  }
  return { monthly, paid, remaining };
}
