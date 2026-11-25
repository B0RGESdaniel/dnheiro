"use server";

import { and, desc, eq, gt, gte, inArray, isNotNull, lt, not } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { accounts, debtPayments, debtRejections, debts, transactions } from "@/db/schema";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { debtInputSchema, manualPaymentSchema, optionalDate, type DebtFormState } from "./schema";

export type ActionResult = { ok: true } | { ok: false; message: string };

const INVALID: ActionResult = { ok: false, message: "Dados inválidos" };

function parseForm(formData: FormData) {
  return debtInputSchema.safeParse({
    direction: formData.get("direction"),
    name: formData.get("name"),
    amount: formData.get("amount"),
    matchType: formData.get("matchType"),
    pattern: formData.get("pattern") ?? "",
    dueDate: formData.get("dueDate") ?? "",
    startDate: formData.get("startDate"),
  });
}

function errorState(error: z.ZodError<z.output<typeof debtInputSchema>>): DebtFormState {
  const { fieldErrors } = z.flattenError(error);
  return {
    ok: false,
    fieldErrors: {
      direction: fieldErrors.direction?.[0],
      name: fieldErrors.name?.[0],
      amount: fieldErrors.amount?.[0],
      matchType: fieldErrors.matchType?.[0],
      pattern: fieldErrors.pattern?.[0],
      dueDate: fieldErrors.dueDate?.[0],
      startDate: fieldErrors.startDate?.[0],
    },
  };
}

export async function createDebt(_prev: DebtFormState, formData: FormData): Promise<DebtFormState> {
  await requireSession();
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);
  await db.insert(debts).values(parsed.data);
  refresh();
  return { ok: true, message: "Pendência criada" };
}

export async function updateDebt(_prev: DebtFormState, formData: FormData): Promise<DebtFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Pendência inválida" };
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);
  const updated = await db.update(debts).set(parsed.data).where(eq(debts.id, id.data)).returning({ id: debts.id });
  if (updated.length === 0) return { ok: false, message: "Pendência não encontrada" };
  refresh();
  return { ok: true, message: "Pendência atualizada" };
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
export async function addManualPayment(debtId: string, amount: string, date: string): Promise<ActionResult> {
  await requireSession();
  const input = manualPaymentSchema.safeParse({ debtId, amount, date });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? "Dados inválidos" };
  await db.insert(debtPayments).values(input.data);
  refresh();
  return { ok: true };
}

/** Inbox or the debts page: this transaction pays (part of) that debt, for its whole amount. */
export async function linkDebtPayment(debtId: string, transactionId: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ debtId: z.uuid(), transactionId: z.uuid() }).safeParse({ debtId, transactionId });
  if (!input.success) return INVALID;

  const [[debt], [tx]] = await Promise.all([
    db.select({ direction: debts.direction }).from(debts).where(eq(debts.id, input.data.debtId)),
    db
      .select({ amount: transactions.amount, date: transactions.date })
      .from(transactions)
      .where(eq(transactions.id, input.data.transactionId)),
  ]);
  if (!debt || !tx) return { ok: false, message: "Pendência ou transação não encontrada" };
  if ((debt.direction === "in") !== tx.amount > 0) {
    return { ok: false, message: debt.direction === "in" ? "Precisa ser uma entrada" : "Precisa ser uma saída" };
  }

  try {
    await db.insert(debtPayments).values({ ...input.data, amount: Math.abs(tx.amount), date: tx.date });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, message: "Essa transação já paga outra pendência" };
    throw error;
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
