"use server";

import { and, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { recurringCharges, recurringExpenses, recurringRejections, recurringSkips, transactions } from "@/db/schema";
import { todayInSaoPaulo } from "@/lib/dates";
import { zodFailure, type ActionResult as FormResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { assignToCharges } from "./charges";
import { expectedDate, hasDirection, nearestPeriod } from "./schedule";
import { recurringInputSchema, type RecurringInput } from "./schema";
import { runRecurringMatch } from "./service";
import { draftFromOccurrences, type RecurringDraft } from "./suggest";

export type ActionResult = { ok: true } | { ok: false; message: string };
export type DraftResult = { ok: true; draft: RecurringDraft } | { ok: false; message: string };

const idsSchema = z.array(z.uuid()).min(1).max(100);

async function loadOccurrences(ids: string[]) {
  return db
    .select({
      id: transactions.id,
      date: transactions.date,
      amount: transactions.amount,
      normalizedDescription: transactions.normalizedDescription,
      accountId: transactions.accountId,
      recurringExpenseId: transactions.recurringExpenseId,
    })
    .from(transactions)
    .where(inArray(transactions.id, ids));
}

function occurrencesProblem(rows: { amount: number; recurringExpenseId: string | null }[], expected: number): string | null {
  if (rows.length !== expected) return "Transação não encontrada";
  if (!rows.every((r) => r.amount < 0) && !rows.every((r) => r.amount > 0)) {
    return "Selecione só saídas ou só entradas";
  }
  if (rows.some((r) => r.recurringExpenseId)) return "Alguma das transações já é de outro recorrente";
  return null;
}

/** Prefills "Tornar recorrente" from the selected transactions. */
export async function draftRecurring(transactionIds: string[]): Promise<DraftResult> {
  await requireSession();
  const ids = idsSchema.safeParse(transactionIds);
  if (!ids.success) return { ok: false, message: "Selecione até 100 transações" };
  const rows = await loadOccurrences(ids.data);
  const problem = occurrencesProblem(rows, ids.data.length);
  if (problem) return { ok: false, message: problem };
  return { ok: true, draft: draftFromOccurrences(rows) };
}

type SaveResult = FormResult<keyof RecurringInput>;

function parseInput(input: RecurringInput) {
  const parsed = recurringInputSchema.safeParse(input);
  if (!parsed.success) return zodFailure<keyof RecurringInput>(parsed.error);
  return { ok: true as const, data: parsed.data };
}

const unlinked = { recurringExpenseId: null, recurringChargeId: null, recurringPeriod: null } as const;

/**
 * Creates a recurring item from occurrences the user knows: each one is linked to the period
 * closest to its date and to the charge closest to its amount, then matching fills in the
 * rest of the history.
 */
export async function createRecurring(input: RecurringInput, transactionIds: string[]): Promise<SaveResult> {
  await requireSession();
  const parsed = parseInput(input);
  if (!parsed.ok) return parsed;
  const ids = z.array(z.uuid()).max(100).safeParse(transactionIds);
  if (!ids.success) return { ok: false, message: "Dados inválidos" };

  const rows = ids.data.length > 0 ? await loadOccurrences(ids.data) : [];
  const problem = ids.data.length > 0 ? occurrencesProblem(rows, ids.data.length) : null;
  if (problem) return { ok: false, message: problem };
  if (rows.some((r) => !hasDirection(r.amount, parsed.data.direction))) {
    return { ok: false, message: parsed.data.direction === "in" ? "As transações são saídas" : "As transações são entradas" };
  }
  const { charges, ...expense } = parsed.data;
  const assigned = assignToCharges(
    rows.map((r) => ({ id: r.id, period: nearestPeriod(expense, r.date), amount: r.amount })),
    charges,
  );
  if (!assigned) {
    return { ok: false, message: "Há mais transações num mesmo período do que cobranças: adicione uma cobrança ou tire uma transação" };
  }

  // One batch = one transaction: the item never exists without its charges and known occurrences.
  const id = crypto.randomUUID();
  const chargeIds = charges.map(() => crypto.randomUUID());
  await db.batch([
    db.insert(recurringExpenses).values({ ...expense, id }),
    db.insert(recurringCharges).values(charges.map((c, i) => ({ ...c, id: chargeIds[i]!, recurringExpenseId: id }))),
    ...assigned.map((a) =>
      db
        .update(transactions)
        .set({
          recurringExpenseId: id,
          recurringChargeId: chargeIds[a.charge]!,
          recurringPeriod: a.period,
          categoryId: sql`coalesce(${transactions.categoryId}, ${expense.categoryId}::uuid)`,
        })
        .where(and(eq(transactions.id, a.id), isNull(transactions.recurringChargeId))),
    ),
  ]);
  await runRecurringMatch();
  refresh();
  return { ok: true };
}

/**
 * Existing occurrences stay linked to the charges kept; a removed charge's occurrences are
 * unlinked. Matching only looks at periods still open.
 */
export async function updateRecurring(id: string, input: RecurringInput): Promise<SaveResult> {
  await requireSession();
  const expenseId = z.uuid().safeParse(id);
  const parsed = parseInput(input);
  if (!expenseId.success) return { ok: false, message: "Dados inválidos" };
  if (!parsed.ok) return parsed;
  const { charges, ...expense } = parsed.data;
  const current = await db
    .select({ id: recurringCharges.id })
    .from(recurringCharges)
    .where(eq(recurringCharges.recurringExpenseId, expenseId.data));
  const currentIds = new Set(current.map((c) => c.id));
  if (charges.some((c) => c.id !== null && !currentIds.has(c.id))) return { ok: false, message: "Cobrança não encontrada" };
  const kept = charges.flatMap((c) => (c.id ? [c.id] : []));
  const removed = [...currentIds].filter((c) => !kept.includes(c));

  const ofThis = eq(recurringCharges.recurringExpenseId, expenseId.data);
  await db.batch([
    db.update(recurringExpenses).set(expense).where(eq(recurringExpenses.id, expenseId.data)),
    ...charges.map(({ id: chargeId, ...charge }) =>
      chargeId
        ? db.update(recurringCharges).set(charge).where(and(eq(recurringCharges.id, chargeId), ofThis))
        : db.insert(recurringCharges).values({ ...charge, recurringExpenseId: expenseId.data }),
    ),
    ...(removed.length > 0
      ? [
          db.update(transactions).set(unlinked).where(inArray(transactions.recurringChargeId, removed)),
          db.delete(recurringCharges).where(and(ofThis, kept.length > 0 ? notInArray(recurringCharges.id, kept) : undefined)),
        ]
      : []),
  ]);
  await runRecurringMatch();
  refresh();
  return { ok: true };
}

/** Cancelled from today on (subscription ended), or active again. */
export async function setRecurringEnded(id: string, ended: boolean): Promise<ActionResult> {
  await requireSession();
  const expenseId = z.uuid().safeParse(id);
  if (!expenseId.success) return { ok: false, message: "Dados inválidos" };
  await db
    .update(recurringExpenses)
    .set({ endedAt: ended ? todayInSaoPaulo() : null })
    .where(eq(recurringExpenses.id, expenseId.data));
  if (!ended) await runRecurringMatch();
  refresh();
  return { ok: true };
}

/** Transactions stay; they just stop being occurrences. */
export async function deleteRecurring(id: string): Promise<ActionResult> {
  await requireSession();
  const expenseId = z.uuid().safeParse(id);
  if (!expenseId.success) return { ok: false, message: "Dados inválidos" };
  await db.batch([
    db.update(transactions).set(unlinked).where(eq(transactions.recurringExpenseId, expenseId.data)),
    db.delete(recurringExpenses).where(eq(recurringExpenses.id, expenseId.data)),
  ]);
  refresh();
  return { ok: true };
}

/** "Not an occurrence": unlinked and remembered, so matching never links it again. */
export async function unlinkOccurrence(transactionId: string): Promise<ActionResult> {
  await requireSession();
  const txId = z.uuid().safeParse(transactionId);
  if (!txId.success) return { ok: false, message: "Dados inválidos" };
  const [row] = await db
    .select({ expenseId: transactions.recurringExpenseId })
    .from(transactions)
    .where(eq(transactions.id, txId.data));
  if (!row?.expenseId) return { ok: false, message: "Transação não está vinculada" };
  await db.batch([
    db.insert(recurringRejections).values({ transactionId: txId.data, recurringExpenseId: row.expenseId }).onConflictDoNothing(),
    db.update(transactions).set(unlinked).where(eq(transactions.id, txId.data)),
  ]);
  await runRecurringMatch();
  refresh();
  return { ok: true };
}

const periodSchema = z.string().regex(/^\d{4}(-\d{2})?$/);

/**
 * Inbox: "this one is the charge's occurrence of that period". With `updateAmount`, the charge's
 * expected amount becomes this one's (a price change).
 */
export async function linkOccurrence(
  transactionId: string,
  chargeId: string,
  period: string,
  { updateAmount = false }: { updateAmount?: boolean } = {},
): Promise<ActionResult> {
  await requireSession();
  const input = z
    .object({ transactionId: z.uuid(), chargeId: z.uuid(), period: periodSchema })
    .safeParse({ transactionId, chargeId, period });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const [tx] = await db
    .select({ amount: transactions.amount, recurringExpenseId: transactions.recurringExpenseId })
    .from(transactions)
    .where(eq(transactions.id, input.data.transactionId));
  const [expense] = await db
    .select({ id: recurringExpenses.id, categoryId: recurringExpenses.categoryId, direction: recurringExpenses.direction })
    .from(recurringCharges)
    .innerJoin(recurringExpenses, eq(recurringExpenses.id, recurringCharges.recurringExpenseId))
    .where(eq(recurringCharges.id, input.data.chargeId));
  if (!tx || !expense) return { ok: false, message: "Não encontrado" };
  if (!hasDirection(tx.amount, expense.direction)) {
    return { ok: false, message: expense.direction === "in" ? "Esse recorrente é de entrada" : "Esse recorrente é de saída" };
  }
  if (tx.recurringExpenseId) return { ok: false, message: "Essa transação já é de um recorrente" };

  const link = db
    .update(transactions)
    .set({
      recurringExpenseId: expense.id,
      recurringChargeId: input.data.chargeId,
      recurringPeriod: input.data.period,
      categoryId: sql`coalesce(${transactions.categoryId}, ${expense.categoryId}::uuid)`,
    })
    .where(and(eq(transactions.id, input.data.transactionId), isNull(transactions.recurringExpenseId)));
  try {
    if (updateAmount) {
      await db.batch([
        link,
        db
          .update(recurringCharges)
          .set({ expectedAmount: Math.abs(tx.amount) })
          .where(eq(recurringCharges.id, input.data.chargeId)),
      ]);
    } else {
      await link;
    }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, message: "Esse período já tem uma ocorrência" };
    throw error;
  }
  await runRecurringMatch();
  refresh();
  return { ok: true };
}

/** Inbox: "none of these is the occurrence" (one-offs). Remembered per expense. */
export async function rejectOccurrences(transactionIds: string[], expenseId: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ ids: idsSchema, expenseId: z.uuid() }).safeParse({ ids: transactionIds, expenseId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  await db
    .insert(recurringRejections)
    .values(input.data.ids.map((transactionId) => ({ transactionId, recurringExpenseId: input.data.expenseId })))
    .onConflictDoNothing();
  await runRecurringMatch();
  refresh();
  return { ok: true };
}

/** Inbox: "no occurrence this period, and that's fine". */
export async function skipPeriod(expenseId: string, period: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ expenseId: z.uuid(), period: periodSchema }).safeParse({ expenseId, period });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  await db.insert(recurringSkips).values({ recurringExpenseId: input.data.expenseId, period: input.data.period }).onConflictDoNothing();
  refresh();
  return { ok: true };
}

/** Inbox: the subscription ended before this period was due. */
export async function endBeforePeriod(expenseId: string, period: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ expenseId: z.uuid(), period: periodSchema }).safeParse({ expenseId, period });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const [expense] = await db.select().from(recurringExpenses).where(eq(recurringExpenses.id, input.data.expenseId));
  if (!expense) return { ok: false, message: "Não encontrada" };
  const due = new Date(`${expectedDate(expense, input.data.period)}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() - 1);
  await db
    .update(recurringExpenses)
    .set({ endedAt: due.toISOString().slice(0, 10) })
    .where(eq(recurringExpenses.id, input.data.expenseId));
  refresh();
  return { ok: true };
}
