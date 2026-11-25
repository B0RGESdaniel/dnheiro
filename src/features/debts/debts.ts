import type { Direction } from "@/features/recurring/schedule";
import { compilePattern, type MatchType } from "@/features/rules/engine";
import type { IsoDate } from "@/lib/dates";

/** "in" = someone owes me (a receber); "out" = I owe someone (a pagar). */
export type DebtDirection = Direction;

export type DebtStatus = "open" | "settled" | "closed";

/** Paid so far and what's left (never negative: overpaying just settles it). */
export function debtBalance(amount: number, payments: readonly { amount: number }[]): { paid: number; remaining: number } {
  const paid = payments.reduce((sum, p) => sum + p.amount, 0);
  return { paid, remaining: Math.max(0, amount - paid) };
}

export function debtStatus(remaining: number, closedAt: IsoDate | null): DebtStatus {
  if (remaining === 0) return "settled";
  return closedAt ? "closed" : "open";
}

/** An open debt, as the Inbox matches it. */
export type MatchableDebt = {
  id: string;
  direction: DebtDirection;
  remaining: number;
  matchType: MatchType | null;
  pattern: string | null;
  startDate: IsoDate;
};

/** A transaction that pays no debt yet and isn't a transfer. */
export type PaymentCandidate = { id: string; date: IsoDate; amount: number; normalizedDescription: string };

export type DebtSuggestion = { transactionId: string; debtIds: string[] };

export const rejectionKey = (transactionId: string, debtId: string) => `${transactionId}:${debtId}`;

/**
 * Transactions that may pay an open debt: the right sign, from its start date, and either the
 * person's name (any amount: partial payments) or, without a name, exactly the remaining
 * balance. Turned-down pairs are skipped. Nothing is linked here.
 */
export function suggestDebtPayments(
  debts: MatchableDebt[],
  candidates: PaymentCandidate[],
  rejected: ReadonlySet<string>,
): DebtSuggestion[] {
  type Tester = ((normalizedDescription: string) => boolean) | null;
  const compiled = debts.flatMap((d): (MatchableDebt & { test: Tester })[] => {
    if (d.remaining <= 0) return [];
    if (!d.matchType || !d.pattern) return [{ ...d, test: null }];
    const test = compilePattern(d.matchType, d.pattern);
    return test ? [{ ...d, test }] : [];
  });
  return candidates.flatMap((tx) => {
    const debtIds = compiled
      .filter(
        (d) =>
          tx.date >= d.startDate &&
          tx.amount !== 0 &&
          (d.direction === "in") === tx.amount > 0 &&
          !rejected.has(rejectionKey(tx.id, d.id)) &&
          (d.test ? d.test(tx.normalizedDescription) : Math.abs(tx.amount) === d.remaining),
      )
      .map((d) => d.id);
    return debtIds.length > 0 ? [{ transactionId: tx.id, debtIds }] : [];
  });
}

/** Open debts past their due date. */
export function isOverdue(debt: { dueDate: IsoDate | null; status: DebtStatus }, today: IsoDate): boolean {
  return debt.status === "open" && debt.dueDate !== null && debt.dueDate < today;
}
