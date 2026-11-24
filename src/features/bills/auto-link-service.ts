import "server-only";
import { and, eq, isNull, lt, notExists } from "drizzle-orm";
import { db } from "@/db";
import { accounts, bills, transactions } from "@/db/schema";
import { matchBillPayments, type PaymentLink } from "./auto-link";

/** Bills with no payment linked yet, and checking outflows not linked to any bill. */
async function loadCandidates() {
  const [unpaid, payments] = await Promise.all([
    db
      .select({ id: bills.id, closeDate: bills.closeDate, dueDate: bills.dueDate, totalAmount: bills.totalAmount })
      .from(bills)
      .where(notExists(db.select().from(transactions).where(eq(transactions.paymentForBillId, bills.id)))),
    db
      .select({ id: transactions.id, date: transactions.date, amount: transactions.amount })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(and(eq(accounts.type, "checking"), lt(transactions.amount, 0), isNull(transactions.paymentForBillId))),
  ]);
  return { unpaid, payments };
}

export async function findBillPaymentLinks(): Promise<PaymentLink[]> {
  const { unpaid, payments } = await loadCandidates();
  return matchBillPayments(unpaid, payments);
}

/** Links bill payments automatically; each becomes a transfer. Returns how many were linked. */
export async function autoLinkBillPayments(): Promise<number> {
  const links = await findBillPaymentLinks();
  let linked = 0;
  for (const link of links) {
    const updated = await db
      .update(transactions)
      .set({ paymentForBillId: link.billId, isTransfer: true })
      .where(and(eq(transactions.id, link.transactionId), isNull(transactions.paymentForBillId)))
      .returning({ id: transactions.id });
    linked += updated.length;
  }
  return linked;
}
