"use server";

import { and, type Column, desc, eq, gt, gte, inArray, isNotNull, lte, not, or, sql, type Table } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { accounts, categories, debtPayments, debts, transactions } from "@/db/schema";
import type { IsoDate } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { splitInputSchema, type SplitInputValues } from "./schema";
import { maxSettlementInflow, rankSettlementCandidates, settlementWindow, type SettlementCandidate } from "./split";

export type SplitCandidate = SettlementCandidate & {
  description: string;
  accountName: string;
  accountColor: string;
  /** What is left of the inflow after paying back other splits. */
  available: number;
};

export type SplitState = {
  expense: { id: string; date: IsoDate; description: string; amount: number };
  /** The current split, if the expense has one. */
  split: {
    debtId: string;
    people: number | null;
    includesMe: boolean;
    expectedBack: number;
    closed: boolean;
    /** Paid back without a transaction (registered on the debts page). */
    manualPaid: number;
    settlements: { id: string; amount: number }[];
  } | null;
  candidates: SplitCandidate[];
};

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

const PICKER_LIMIT = 60;
// Transitional: inflows filed there before splits existed come first; the category goes once empty.
const REIMBURSEMENTS_CATEGORY = "Reembolsos";

/**
 * How an inflow is already used outside the debt `debtId`: the part paying back other splits, and
 * whether it pays a plain debt (which takes it whole).
 */
/** `"table"."column"`: Drizzle drops the table name in single-table selects, which makes subqueries ambiguous. */
function qualified(table: Table, column: Column) {
  return sql`${table}.${sql.identifier(column.name)}`;
}

function otherUses(debtId: string | null) {
  const payDebtId = qualified(debtPayments, debtPayments.debtId);
  const payTransactionId = qualified(debtPayments, debtPayments.transactionId);
  const transactionId = qualified(transactions, transactions.id);
  const other = debtId ? sql`and ${payDebtId} <> ${debtId}` : sql``;
  return {
    usedElsewhere: sql<number>`coalesce((select sum(${qualified(debtPayments, debtPayments.amount)}) from ${debtPayments}
      where ${payTransactionId} = ${transactionId} ${other}), 0)`.mapWith(Number),
    onPlainDebt: sql<boolean>`exists (select 1 from ${debtPayments} inner join ${debts} on ${qualified(debts, debts.id)} = ${payDebtId}
      where ${payTransactionId} = ${transactionId} and not ${qualified(debts, debts.split)})`,
  };
}

/** A manual edit is a decision: the transaction leaves the Inbox (the first review time is kept). */
const reviewed = { reviewedAt: sql`coalesce(${transactions.reviewedAt}, now())` };

async function loadExpense(id: string) {
  const [expense] = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      isTransfer: transactions.isTransfer,
    })
    .from(transactions)
    .where(eq(transactions.id, id));
  if (!expense) return { ok: false as const, message: "Transação não encontrada" };
  if (expense.amount >= 0 || expense.isTransfer) return { ok: false as const, message: "Só saídas podem ser divididas" };
  const [debt] = await db
    .select({ id: debts.id, people: debts.people, includesMe: debts.includesMe, amount: debts.amount, closedAt: debts.closedAt })
    .from(debts)
    .where(eq(debts.sourceTransactionId, id));
  return { ok: true as const, expense, debt: debt ?? null };
}

/** Opens the helper: the split as it is and the inflows that may pay it back. */
export async function loadSplit(transactionId: string): Promise<Result<{ state: SplitState }>> {
  await requireSession();
  const id = z.uuid().safeParse(transactionId);
  if (!id.success) return { ok: false, message: "Transação inválida" };
  const loaded = await loadExpense(id.data);
  if (!loaded.ok) return loaded;
  const { expense, debt } = loaded;

  const payments = debt
    ? await db
        .select({ transactionId: debtPayments.transactionId, amount: debtPayments.amount })
        .from(debtPayments)
        .where(eq(debtPayments.debtId, debt.id))
    : [];
  const settlements = payments.flatMap((p) => (p.transactionId ? [{ id: p.transactionId, amount: p.amount }] : []));
  const linkedIds = settlements.map((p) => p.id);
  const { from, to } = settlementWindow(expense.date);
  const others = otherUses(debt?.id ?? null);
  const rows = await db
    .select({
      ...others,
      id: transactions.id,
      date: transactions.date,
      amount: transactions.amount,
      description: transactions.description,
      accountName: accounts.name,
      accountColor: accounts.color,
      categoryName: categories.name,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .where(
      and(
        gt(transactions.amount, 0),
        not(transactions.isTransfer),
        not(others.onPlainDebt),
        sql`${transactions.amount} > ${others.usedElsewhere}`,
        or(
          and(gte(transactions.date, from), lte(transactions.date, to), lte(transactions.amount, maxSettlementInflow(-expense.amount))),
          linkedIds.length > 0 ? inArray(transactions.id, linkedIds) : undefined,
        ),
      ),
    )
    .orderBy(desc(transactions.date))
    .limit(PICKER_LIMIT * 2);

  const candidates = rankSettlementCandidates(
    expense.date,
    rows.map(({ id, date, amount, description, accountName, accountColor, categoryName, usedElsewhere }) => ({
      id,
      date,
      amount,
      description,
      accountName,
      accountColor,
      available: amount - usedElsewhere,
      linked: linkedIds.includes(id),
      reimbursement: categoryName === REIMBURSEMENTS_CATEGORY,
    })),
  ).slice(0, PICKER_LIMIT);

  return {
    ok: true,
    state: {
      expense: { id: expense.id, date: expense.date, description: expense.description, amount: expense.amount },
      split: debt
        ? {
            debtId: debt.id,
            people: debt.people,
            includesMe: debt.includesMe ?? true,
            expectedBack: debt.amount,
            closed: debt.closedAt !== null,
            manualPaid: payments.filter((p) => !p.transactionId).reduce((sum, p) => sum + p.amount, 0),
            settlements,
          }
        : null,
      candidates,
    },
  };
}

/**
 * Marks the expense as split (or updates it): a receivable for what comes back, paid by the
 * chosen inflows for the amount given to each. An inflow used whole is a settlement and loses
 * its category; one used in part keeps it, the rest of it being income. Only my part of the
 * expense counts from now on.
 */
export async function saveSplit(transactionId: string, values: SplitInputValues): Promise<Result> {
  await requireSession();
  const id = z.uuid().safeParse(transactionId);
  if (!id.success) return { ok: false, message: "Transação inválida" };
  const input = splitInputSchema.safeParse(values);
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? "Dados inválidos" };
  const { people, includesMe, expectedBack, settlements: chosen } = input.data;
  const settlementIds = chosen.map((c) => c.id);
  if (new Set(settlementIds).size !== settlementIds.length) return { ok: false, message: "Entrada repetida" };

  const loaded = await loadExpense(id.data);
  if (!loaded.ok) return loaded;
  const { expense, debt } = loaded;
  if (expectedBack > -expense.amount) return { ok: false, message: "O valor a receber passa do valor da despesa" };

  const settlements =
    settlementIds.length > 0
      ? await db
          .select({
            id: transactions.id,
            date: transactions.date,
            amount: transactions.amount,
            isTransfer: transactions.isTransfer,
            ...otherUses(debt?.id ?? null),
          })
          .from(transactions)
          .where(inArray(transactions.id, settlementIds))
      : [];
  if (settlements.length !== settlementIds.length) return { ok: false, message: "Entrada não encontrada" };
  if (settlements.some((s) => s.amount <= 0 || s.isTransfer)) return { ok: false, message: "Só entradas abatem a despesa" };
  if (settlements.some((s) => s.onPlainDebt)) return { ok: false, message: "Alguma das entradas já paga outra pendência" };
  const byId = new Map(settlements.map((s) => [s.id, s]));
  if (chosen.some((c) => c.amount > byId.get(c.id)!.amount - byId.get(c.id)!.usedElsewhere)) {
    return { ok: false, message: "Uma entrada não pode abater mais do que tem disponível" };
  }

  const debtId = debt?.id ?? crypto.randomUUID();
  // Used whole across every split it pays.
  const whole = chosen.filter((c) => c.amount + byId.get(c.id)!.usedElsewhere === byId.get(c.id)!.amount).map((c) => c.id);
  const splitValues = { amount: expectedBack, people, includesMe };
  await db.batch([
    debt
      ? db.update(debts).set(splitValues).where(eq(debts.id, debtId))
      : db.insert(debts).values({
          ...splitValues,
          id: debtId,
          direction: "in",
          name: expense.description.slice(0, 60),
          split: true,
          sourceTransactionId: expense.id,
          startDate: settlementWindow(expense.date).from,
        }),
    // Linked inflows are written again with their amounts; payments by hand stay.
    db.delete(debtPayments).where(and(eq(debtPayments.debtId, debtId), isNotNull(debtPayments.transactionId))),
    ...(chosen.length > 0
      ? [
          db
            .insert(debtPayments)
            .values(chosen.map((c) => ({ debtId, transactionId: c.id, amount: c.amount, date: byId.get(c.id)!.date }))),
        ]
      : []),
    ...(whole.length > 0
      ? [db.update(transactions).set({ categoryId: null, ...reviewed }).where(inArray(transactions.id, whole))]
      : []),
    db.update(transactions).set(reviewed).where(eq(transactions.id, expense.id)),
  ]);
  refresh();
  return { ok: true };
}

/** Undoes the split: the receivable and its links go; the inflows count as income again. */
export async function removeSplit(transactionId: string): Promise<Result> {
  await requireSession();
  const id = z.uuid().safeParse(transactionId);
  if (!id.success) return { ok: false, message: "Transação inválida" };
  await db.delete(debts).where(eq(debts.sourceTransactionId, id.data));
  refresh();
  return { ok: true };
}
