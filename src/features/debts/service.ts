import "server-only";
import { and, gte, inArray, isNotNull, not } from "drizzle-orm";
import { db } from "@/db";
import { debtPayments, debtRejections, transactions } from "@/db/schema";
import { rejectionKey, suggestDebtPayments, type DebtSuggestion } from "./debts";
import { listOpenDebts } from "./queries";

/** Transactions that may pay an open debt, for the Inbox. Derived: nothing is stored. */
export async function previewDebtSuggestions(): Promise<DebtSuggestion[]> {
  const open = await listOpenDebts();
  if (open.length === 0) return [];
  const since = open.map((d) => d.startDate).sort()[0]!;

  // Manual payments have no transaction: a NULL in NOT IN would exclude every row.
  const paying = db.select({ id: debtPayments.transactionId }).from(debtPayments).where(isNotNull(debtPayments.transactionId));
  const [candidates, rejections] = await Promise.all([
    db
      .select({
        id: transactions.id,
        date: transactions.date,
        amount: transactions.amount,
        normalizedDescription: transactions.normalizedDescription,
      })
      .from(transactions)
      .where(and(gte(transactions.date, since), not(transactions.isTransfer), not(inArray(transactions.id, paying)))),
    db
      .select({ transactionId: debtRejections.transactionId, debtId: debtRejections.debtId })
      .from(debtRejections)
      .where(inArray(debtRejections.debtId, open.map((d) => d.id))),
  ]);
  return suggestDebtPayments(open, candidates, new Set(rejections.map((r) => rejectionKey(r.transactionId, r.debtId))));
}

