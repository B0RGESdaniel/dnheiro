import { addDays, type IsoDate } from "@/lib/dates";

/**
 * Derived, for the label: a chargeback comes back on the card the purchase was made on;
 * otherwise all of it is a reimbursement, part of it a split.
 */
export type SplitKind = "chargeback" | "reimbursement" | "split";

/**
 * What the others owe on an expense of `total` cents (positive) split among `people`: everyone
 * else's share when I'm one of them, the whole of it when I'm not. Rounded to the cent.
 */
export function expectedBack(total: number, people: number, includesMe: boolean): number {
  if (!includesMe) return total;
  if (people < 2) return 0;
  return Math.round((total * (people - 1)) / people);
}

export function splitKind({ received, total, sameCard }: { received: number; total: number; sameCard: boolean }): SplitKind {
  if (sameCard) return "chargeback";
  return received >= total ? "reimbursement" : "split";
}

/**
 * What comes back on a split and what is still to come. Closed with a balance left, only what
 * came back counts (nothing more is coming); the same rule `ownAmount` applies in SQL.
 */
export function splitBalance(expected: number, received: number, closed: boolean): { back: number; remaining: number } {
  const back = closed ? Math.min(expected, received) : expected;
  return { back, remaining: closed ? 0 : Math.max(0, expected - received) };
}

/** Inflows above the expense by more than this aren't offered: nobody pays back that much more. */
export const SETTLEMENT_MARGIN = 5000;

/** Largest inflow offered for an expense of `total` cents (positive). */
export function maxSettlementInflow(total: number): number {
  return total + SETTLEMENT_MARGIN;
}

/** Settlements come from a week before the expense (someone paid ahead) to four months after. */
export const SETTLEMENT_DAYS_BEFORE = 7;
export const SETTLEMENT_DAYS_AFTER = 120;

/** Inflows offered as settlements of an expense on `expenseDate`. */
export function settlementWindow(expenseDate: IsoDate): { from: IsoDate; to: IsoDate } {
  return { from: addDays(expenseDate, -SETTLEMENT_DAYS_BEFORE), to: addDays(expenseDate, SETTLEMENT_DAYS_AFTER) };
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

/** An open split, as the review matches inflows against it. */
export type OpenSplit = { id: string; date: IsoDate; remaining: number };

/** An inflow not used whole by settlements and not a transfer. */
export type InflowCandidate = { id: string; date: IsoDate; amount: number };

export type SettlementSuggestion = { transactionId: string; splitIds: string[] };

export const settlementRejectionKey = (transactionId: string, splitId: string) => `${transactionId}:${splitId}`;

/**
 * "Is this the settlement of split W?": an inflow of exactly what is still to come back, inside
 * the split's window, not turned down before. Splits closest in date come first. Nothing is
 * linked here.
 */
export function suggestSettlements(
  splits: OpenSplit[],
  inflows: InflowCandidate[],
  rejected: ReadonlySet<string>,
): SettlementSuggestion[] {
  const open = splits.filter((s) => s.remaining > 0).map((s) => ({ ...s, window: settlementWindow(s.date) }));
  const distance = (a: IsoDate, b: IsoDate) => Math.abs(Date.parse(a) - Date.parse(b));
  return inflows.flatMap((tx) => {
    const splitIds = open
      .filter(
        (s) =>
          tx.amount === s.remaining &&
          tx.date >= s.window.from &&
          tx.date <= s.window.to &&
          !rejected.has(settlementRejectionKey(tx.id, s.id)),
      )
      .sort((a, b) => distance(a.date, tx.date) - distance(b.date, tx.date) || a.id.localeCompare(b.id))
      .map((s) => s.id);
    return splitIds.length > 0 ? [{ transactionId: tx.id, splitIds }] : [];
  });
}
