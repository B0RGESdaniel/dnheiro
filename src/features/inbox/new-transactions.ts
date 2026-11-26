import type { IsoDate } from "@/lib/dates";

/** A transaction not reviewed yet (`reviewed_at` null): it arrived after the Inbox started tracking. */
export type NewTransaction = {
  id: string;
  date: IsoDate;
  amount: number;
  description: string;
  accountName: string;
  accountColor: string;
  categoryId: string | null;
  isTransfer: boolean;
  /** Linked as the payment of a card bill. */
  paysBill: boolean;
  /** Occurrence of this recurring item (which may have set the category). */
  recurringName: string | null;
};

/** What classified it on arrival. */
export type AutoReason = "bill-payment" | "transfer" | "recurring" | "rule";

export type AutoClassified = NewTransaction & { reason: AutoReason };

/**
 * New transactions in the Inbox's two blocks: without a category (and not a transfer), to be
 * classified by hand; and the ones something already classified (a rule, a recurring item, a
 * bill payment or a transfer pair), to be confirmed. Newest first in both.
 */
export function splitNewTransactions(rows: NewTransaction[]): { uncategorized: NewTransaction[]; automatic: AutoClassified[] } {
  const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
  const uncategorized: NewTransaction[] = [];
  const automatic: AutoClassified[] = [];
  for (const tx of sorted) {
    if (tx.paysBill) automatic.push({ ...tx, reason: "bill-payment" });
    else if (tx.isTransfer) automatic.push({ ...tx, reason: "transfer" });
    else if (!tx.categoryId) uncategorized.push(tx);
    else automatic.push({ ...tx, reason: tx.recurringName ? "recurring" : "rule" });
  }
  return { uncategorized, automatic };
}
