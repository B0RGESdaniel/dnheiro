"use server";

import { and, desc, eq, gt, gte, inArray, isNotNull, lt, not, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { accounts, debtPayments, debtRejections, debts, transactions } from "@/db/schema";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { zodFailure, type ActionResult as FormResult } from "@/lib/action-result";
import { defaultSettlement } from "./split";
import {
  debtInputSchema,
  manualPaymentSchema,
  optionalDate,
  type DebtFormValues,
  type ManualPaymentValues,
} from "./schema";

export type ActionResult = { ok: true } | { ok: false; message: string };

const INVALID: ActionResult = { ok: false, message: "Dados inválidos" };

/** Creates a debt, or updates the one with `id`. */
export async function saveDebt(values: DebtFormValues, id?: string): Promise<FormResult<keyof DebtFormValues>> {
  await requireSession();
  const parsed = debtInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Pendência inválida" };

  if (target) {
    const updated = await db.update(debts).set(parsed.data).where(eq(debts.id, target.data)).returning({ id: debts.id });
    if (updated.length === 0) return { ok: false, message: "Pendência não encontrada" };
  } else {
    await db.insert(debts).values(parsed.data);
  }
  refresh();
  return { ok: true };
}

/** Its payments go with it; the transactions stay. */
export async function deleteDebt(debtId: string): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(debtId);
  if (!id.success) return INVALID;
  await db.delete(debts).where(eq(debts.id, id.data));
  refresh();
  return { ok: true };
}

/** Give up on the rest (forgiven, lost) or reopen it. */
export async function setDebtClosed(debtId: string, closed: boolean): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(debtId);
  if (!id.success) return INVALID;
  await db
    .update(debts)
    .set({ closedAt: closed ? todayInSaoPaulo() : null })
    .where(eq(debts.id, id.data));
  refresh();
  return { ok: true };
}

/** Inbox: a debt past due gets a new date, or none. */
export async function setDebtDueDate(debtId: string, dueDate: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ id: z.uuid(), dueDate: optionalDate }).safeParse({ id: debtId, dueDate });
  if (!input.success) return INVALID;
  await db.update(debts).set({ dueDate: input.data.dueDate }).where(eq(debts.id, input.data.id));
  refresh();
  return { ok: true };
}

/** A payment without a transaction (cash, or one outside the connected accounts). */
export async function addManualPayment(
  debtId: string,
  values: ManualPaymentValues,
): Promise<FormResult<keyof ManualPaymentValues>> {
  await requireSession();
  const id = z.uuid().safeParse(debtId);
  if (!id.success) return INVALID;
  const input = manualPaymentSchema.safeParse(values);
  if (!input.success) return zodFailure(input.error);
  await db.insert(debtPayments).values({ ...input.data, debtId: id.data });
  refresh();
  return { ok: true };
}

/**
 * Inbox or the debts page: this transaction pays (part of) that debt, for its whole amount. A
 * split takes only what is still owed (the rest of the inflow stays income); used whole, the
 * inflow is a settlement and loses its category.
 */
export async function linkDebtPayment(debtId: string, transactionId: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ debtId: z.uuid(), transactionId: z.uuid() }).safeParse({ debtId, transactionId });
  if (!input.success) return INVALID;

  const [[debt], [tx]] = await Promise.all([
    db
      .select({
        direction: debts.direction,
        split: debts.split,
        owed: sql<number>`${debts.amount} - coalesce((select sum(${debtPayments.amount}) from ${debtPayments} where ${debtPayments.debtId} = ${debts.id}), 0)`.mapWith(Number),
      })
      .from(debts)
      .where(eq(debts.id, input.data.debtId)),
    db
      .select({
        amount: transactions.amount,
        date: transactions.date,
        // Already paying back splits (part of it), or a plain debt (all of it).
        used: sql<number>`coalesce((select sum(${debtPayments.amount}) from ${debtPayments} where ${debtPayments.transactionId} = ${transactions.id}), 0)`.mapWith(Number),
      })
      .from(transactions)
      .where(eq(transactions.id, input.data.transactionId)),
  ]);
  if (!debt || !tx) return { ok: false, message: "Pendência ou transação não encontrada" };
  if ((debt.direction === "in") !== tx.amount > 0) {
    return { ok: false, message: debt.direction === "in" ? "Precisa ser uma entrada" : "Precisa ser uma saída" };
  }

  // A plain debt takes the transaction whole; a split takes what is left of it, up to what is owed.
  if (!debt.split && tx.used > 0) return { ok: false, message: "Essa transação já paga outra pendência" };
  const amount = debt.split ? defaultSettlement(tx.amount - tx.used, debt.owed) : Math.abs(tx.amount);
  if (debt.split && tx.used >= tx.amount) return { ok: false, message: "Essa entrada já foi usada inteira em outros acertos" };
  if (amount <= 0) return { ok: false, message: "Essa pendência já está quitada" };
  try {
    await db.insert(debtPayments).values({ ...input.data, amount, date: tx.date });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, message: "Essa transação já paga essa pendência" };
    throw error;
  }
  if (debt.split && tx.used + amount === tx.amount) {
    await db
      .update(transactions)
      .set({ categoryId: null, reviewedAt: sql`coalesce(${transactions.reviewedAt}, now())` })
      .where(eq(transactions.id, input.data.transactionId));
  }
  refresh();
  return { ok: true };
}

export async function removeDebtPayment(paymentId: string): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(paymentId);
  if (!id.success) return INVALID;
  await db.delete(debtPayments).where(eq(debtPayments.id, id.data));
  refresh();
  return { ok: true };
}

/** Inbox: "not a payment of these debts". Remembered, so it isn't asked again. */
export async function rejectDebtSuggestion(transactionId: string, debtIds: string[]): Promise<ActionResult> {
  await requireSession();
  const input = z
    .object({ transactionId: z.uuid(), debtIds: z.array(z.uuid()).min(1).max(20) })
    .safeParse({ transactionId, debtIds });
  if (!input.success) return INVALID;
  await db
    .insert(debtRejections)
    .values(input.data.debtIds.map((debtId) => ({ transactionId: input.data.transactionId, debtId })))
    .onConflictDoNothing();
  refresh();
  return { ok: true };
}

export type DebtCandidate = {
  id: string;
  date: IsoDate;
  amount: number;
  description: string;
  accountName: string;
  accountColor: string;
};

const PICKER_LIMIT = 40;

/** To link by hand: recent transactions of the debt's sign, from its start date, paying no debt yet. */
export async function listDebtCandidates(
  debtId: string,
): Promise<{ ok: true; candidates: DebtCandidate[] } | { ok: false; message: string }> {
  await requireSession();
  const id = z.uuid().safeParse(debtId);
  if (!id.success) return { ok: false, message: "Pendência inválida" };
  const [debt] = await db
    .select({ direction: debts.direction, startDate: debts.startDate })
    .from(debts)
    .where(eq(debts.id, id.data));
  if (!debt) return { ok: false, message: "Pendência não encontrada" };

  const paying = db.select({ id: debtPayments.transactionId }).from(debtPayments).where(isNotNull(debtPayments.transactionId));
  const candidates = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      amount: transactions.amount,
      description: transactions.description,
      accountName: accounts.name,
      accountColor: accounts.color,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        gte(transactions.date, debt.startDate),
        debt.direction === "in" ? gt(transactions.amount, 0) : lt(transactions.amount, 0),
        not(transactions.isTransfer),
        not(inArray(transactions.id, paying)),
      ),
    )
    .orderBy(desc(transactions.date))
    .limit(PICKER_LIMIT);
  return { ok: true, candidates };
}
