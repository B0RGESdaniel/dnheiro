"use server";

import { and, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { refresh } from "next/cache";
import { FINANCE, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { accounts, bills, transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { listPaymentCandidates, type PaymentCandidate } from "./queries";

const ids = z.object({ billId: z.uuid(), transactionId: z.uuid() });

export async function getPaymentCandidates(billId: string): Promise<PaymentCandidate[]> {
  await requireSession();
  const id = z.uuid().safeParse(billId);
  return id.success ? listPaymentCandidates(id.data) : [];
}

/** Links a checking outflow as (part of) a bill's payment; it becomes a transfer. */
export async function linkBillPayment(billId: string, transactionId: string): Promise<{ ok: boolean }> {
  await requireSession();
  const input = ids.safeParse({ billId, transactionId });
  if (!input.success) return { ok: false };

  const [bill] = await db.select({ id: bills.id }).from(bills).where(eq(bills.id, input.data.billId));
  if (!bill) return { ok: false };

  const checkingIds = db.select({ id: accounts.id }).from(accounts).where(eq(accounts.type, "checking"));
  const updated = await db
    .update(transactions)
    .set({ paymentForBillId: bill.id, kind: "transfer" })
    .where(
      and(
        eq(transactions.id, input.data.transactionId),
        isNull(transactions.paymentForBillId),
        lt(transactions.amount, 0),
        // Only checking accounts pay bills.
        inArray(transactions.accountId, checkingIds),
      ),
    )
    .returning({ id: transactions.id });
  invalidate(FINANCE);
  refresh();
  return { ok: updated.length > 0 };
}

/** Unlinks a payment; it goes back to counting as a regular outflow. */
export async function unlinkBillPayment(transactionId: string): Promise<{ ok: boolean }> {
  await requireSession();
  const id = z.uuid().safeParse(transactionId);
  if (!id.success) return { ok: false };

  const updated = await db
    .update(transactions)
    .set({ paymentForBillId: null, kind: "regular" })
    .where(and(eq(transactions.id, id.data), isNotNull(transactions.paymentForBillId)))
    .returning({ id: transactions.id });
  invalidate(FINANCE);
  refresh();
  return { ok: updated.length > 0 };
}

