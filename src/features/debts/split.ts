import { addDays, type IsoDate } from "@/lib/dates";

/** Derived from what came back: all of it is a reimbursement, part of it a split. */
export type SplitKind = "reimbursement" | "split";

/**
 * What the others owe on an expense of `total` cents (positive) split among `people`: everyone
 * else's share when I'm one of them, the whole of it when I'm not. Rounded to the cent.
 */
export function expectedBack(total: number, people: number, includesMe: boolean): number {
  if (!includesMe) return total;
  if (people < 2) return 0;
  return Math.round((total * (people - 1)) / people);
}

export function splitKind(received: number, total: number): SplitKind {
  return received >= total ? "reimbursement" : "split";
}

/** Inflows above the expense by more than this aren't offered: nobody pays back that much more. */
export const SETTLEMENT_MARGIN = 5000;

/** Largest inflow offered for an expense of `total` cents (positive). */
export function maxSettlementInflow(total: number): number {
  return total + SETTLEMENT_MARGIN;
}

/** Inflows offered as settlements: from a week before the expense (someone paid ahead) to four months after. */
export function settlementWindow(expenseDate: IsoDate): { from: IsoDate; to: IsoDate } {
  return { from: addDays(expenseDate, -7), to: addDays(expenseDate, 120) };
}

export type SettlementCandidate = { id: string; date: IsoDate; amount: number; linked: boolean; reimbursement: boolean };

/**
 * Picker order: the ones already linked, then the ones filed as reimbursements, then by how
 * close they are to the expense.
 */
export function rankSettlementCandidates<T extends SettlementCandidate>(expenseDate: IsoDate, candidates: T[]): T[] {
  const distance = (d: IsoDate) => Math.abs(Date.parse(d) - Date.parse(expenseDate));
  return [...candidates].sort(
    (a, b) =>
      Number(b.linked) - Number(a.linked) ||
      Number(b.reimbursement) - Number(a.reimbursement) ||
      distance(a.date) - distance(b.date) ||
      a.id.localeCompare(b.id),
  );
}

/**
 * How much an inflow pays back by default: all of it, up to what is still owed. What it brings
 * beyond that stays income.
 */
export function defaultSettlement(inflow: number, owed: number): number {
  return Math.max(0, Math.min(inflow, owed));
}
