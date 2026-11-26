import type { Direction } from "@/features/recurring/schedule";

type ItemLike = { direction: Direction; amount: number; paid: { amount: number } | null };

/** Expected costs and income of a project's items: what was paid when linked, the estimate otherwise. */
export function itemTotals(items: readonly ItemLike[]): { expense: number; income: number } {
  let expense = 0;
  let income = 0;
  for (const item of items) {
    const value = item.paid?.amount ?? item.amount;
    if (item.direction === "in") income += value;
    else expense += value;
  }
  return { expense, income };
}

/** A cost is paid by an outflow, an income by an inflow. */
export function settlesItem(direction: Direction, transactionAmount: number): boolean {
  return direction === "in" ? transactionAmount > 0 : transactionAmount < 0;
}

/**
 * What completing a project does to its reserve: nothing without an active one, archive it along when
 * it's empty, ask when money is still in it (keep it reserved, or free it).
 */
export function reserveOnComplete(reserve: { archived: boolean; balance: number } | null): "none" | "archive" | "ask" {
  if (!reserve || reserve.archived) return "none";
  return reserve.balance > 0 ? "ask" : "archive";
}
