"use server";

import { and, desc, eq, gt, gte, inArray, lte, ne, or, sql, type Column, type Table } from "drizzle-orm";
import { refresh } from "next/cache";
import { FINANCE, SETUP, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { accounts, categories, splitRejections, splitSettlements, splits, transactions } from "@/db/schema";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { splitInputSchema, type SplitInputValues } from "./schema";
import { defaultSettlement, maxSettlementInflow, rankSettlementCandidates, settlementWindow, type SettlementCandidate } from "./split";

export type SplitCandidate = SettlementCandidate & {
  description: string;
  accountId: string;
  accountName: string;
  accountColor: string;
  /** What is left of the inflow after paying back other splits. */
  available: number;
};

export type SplitState = {
  /** `onCard`: bought on a credit card, so an inflow back on it is a chargeback. */
  expense: { id: string; date: IsoDate; description: string; amount: number; accountId: string; onCard: boolean };
  /** The current split, if the expense has one. */
  split: {
    id: string;
    people: number | null;
    includesMe: boolean;
    expectedBack: number;
    closed: boolean;
    settlements: { id: string; amount: number }[];
  } | null;
  candidates: SplitCandidate[];
};

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

const INVALID = { ok: false as const, message: "Dados inválidos" };

const PICKER_LIMIT = 60;
// Transitional: inflows filed there before splits existed come first; the category goes once empty.
const REIMBURSEMENTS_CATEGORY = "Reembolsos";

/** `"table"."column"`: Drizzle drops the table name in single-table selects, which makes subqueries ambiguous. */
function qualified(table: Table, column: Column) {
  return sql`${table}.${sql.identifier(column.name)}`;
}

/** The part of an inflow already paying back splits other than `splitId`. */
function usedElsewhere(splitId: string | null) {
  const settlementSplitId = qualified(splitSettlements, splitSettlements.splitId);
  const other = splitId ? sql`and ${settlementSplitId} <> ${splitId}` : sql``;
  return sql<number>`coalesce((select sum(${qualified(splitSettlements, splitSettlements.amount)}) from ${splitSettlements}
    where ${qualified(splitSettlements, splitSettlements.transactionId)} = ${qualified(transactions, transactions.id)} ${other}), 0)`.mapWith(Number);
}

/** A manual edit is a decision: the transaction leaves Revisão (the first review time is kept). */
const reviewed = { reviewedAt: sql`coalesce(${transactions.reviewedAt}, now())` };

async function loadExpense(id: string) {
  const [expense] = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      accountId: transactions.accountId,
      onCard: sql<boolean>`${accounts.type} = 'credit'`,
      kind: transactions.kind,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(eq(transactions.id, id));
  if (!expense) return { ok: false as const, message: "Transação não encontrada" };
  if (expense.amount >= 0 || expense.kind !== "regular") return { ok: false as const, message: "Só saídas podem ser divididas" };
  const [split] = await db
    .select({ id: splits.id, people: splits.people, includesMe: splits.includesMe, expectedBack: splits.expectedBack, closedAt: splits.closedAt })
    .from(splits)
    .where(eq(splits.transactionId, id));
  return { ok: true as const, expense, split: split ?? null };
}

/** Opens the helper: the split as it is and the inflows that may pay it back. */
export async function loadSplit(transactionId: string): Promise<Result<{ state: SplitState }>> {
  await requireSession();
  const id = z.uuid().safeParse(transactionId);
  if (!id.success) return { ok: false, message: "Transação inválida" };
  const loaded = await loadExpense(id.data);
  if (!loaded.ok) return loaded;
  const { expense, split } = loaded;

  const settlements = split
    ? await db
        .select({ id: splitSettlements.transactionId, amount: splitSettlements.amount })
        .from(splitSettlements)
        .where(eq(splitSettlements.splitId, split.id))
    : [];
  const linkedIds = settlements.map((p) => p.id);
  const { from, to } = settlementWindow(expense.date);
  const used = usedElsewhere(split?.id ?? null);
  const rows = await db
    .select({
      usedElsewhere: used,
      id: transactions.id,
      accountId: transactions.accountId,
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
        ne(transactions.kind, "transfer"),
        sql`${transactions.amount} > ${used}`,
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
    rows.map(({ id, date, amount, description, accountId, accountName, accountColor, categoryName, usedElsewhere }) => ({
      id,
      date,
      amount,
      description,
      accountId,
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
      expense: { id: expense.id, date: expense.date, description: expense.description, amount: expense.amount, accountId: expense.accountId, onCard: expense.onCard },
      split: split
        ? {
            id: split.id,
            people: split.people,
            includesMe: split.includesMe,
            expectedBack: split.expectedBack,
            closed: split.closedAt !== null,
            settlements,
          }
        : null,
      candidates,
    },
  };
}

/**
 * Marks the expense as split (or updates it): what comes back, paid by the chosen inflows for the amount given to each. An inflow used whole is a settlement and loses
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
  const { expense, split } = loaded;
  if (expectedBack > -expense.amount) return { ok: false, message: "O valor a receber passa do valor da despesa" };

  const settlements =
    settlementIds.length > 0
      ? await db
          .select({
            id: transactions.id,
            date: transactions.date,
            amount: transactions.amount,
            kind: transactions.kind,
            usedElsewhere: usedElsewhere(split?.id ?? null),
          })
          .from(transactions)
          .where(inArray(transactions.id, settlementIds))
      : [];
  if (settlements.length !== settlementIds.length) return { ok: false, message: "Entrada não encontrada" };
  if (settlements.some((s) => s.amount <= 0 || s.kind === "transfer")) return { ok: false, message: "Só entradas abatem a despesa" };
  const byId = new Map(settlements.map((s) => [s.id, s]));
  if (chosen.some((c) => c.amount > byId.get(c.id)!.amount - byId.get(c.id)!.usedElsewhere)) {
    return { ok: false, message: "Uma entrada não pode abater mais do que tem disponível" };
  }

  const splitId = split?.id ?? crypto.randomUUID();
  // Used whole across every split it pays.
  const whole = chosen.filter((c) => c.amount + byId.get(c.id)!.usedElsewhere === byId.get(c.id)!.amount).map((c) => c.id);
  const splitValues = { expectedBack, people, includesMe };
  await db.batch([
    split
      ? db.update(splits).set(splitValues).where(eq(splits.id, splitId))
      : db.insert(splits).values({ ...splitValues, id: splitId, transactionId: expense.id }),
    // Linked inflows are written again with their amounts.
    db.delete(splitSettlements).where(eq(splitSettlements.splitId, splitId)),
    ...(chosen.length > 0
      ? [db.insert(splitSettlements).values(chosen.map((c) => ({ splitId, transactionId: c.id, amount: c.amount })))]
      : []),
    ...(whole.length > 0
      ? [db.update(transactions).set({ categoryId: null, ...reviewed }).where(inArray(transactions.id, whole))]
      : []),
    db.update(transactions).set(reviewed).where(eq(transactions.id, expense.id)),
  ]);
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Undoes the split: it and its links go; the inflows count as income again. */
export async function removeSplit(transactionId: string): Promise<Result> {
  await requireSession();
  const id = z.uuid().safeParse(transactionId);
  if (!id.success) return { ok: false, message: "Transação inválida" };
  await db.delete(splits).where(eq(splits.transactionId, id.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Closed: nothing more comes back, my part is the total minus what came. Reopened: waits for the rest again. */
export async function setSplitClosed(splitId: string, closed: boolean): Promise<Result> {
  await requireSession();
  const id = z.uuid().safeParse(splitId);
  if (!id.success) return INVALID;
  await db
    .update(splits)
    .set({ closedAt: closed ? todayInSaoPaulo() : null })
    .where(eq(splits.id, id.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/**
 * Review: "this inflow is the settlement of that split". It pays back what is left of it, up to
 * what is still owed; used whole, it loses its category (it isn't income).
 */
export async function linkSettlement(splitId: string, transactionId: string): Promise<Result> {
  await requireSession();
  const input = z.object({ splitId: z.uuid(), transactionId: z.uuid() }).safeParse({ splitId, transactionId });
  if (!input.success) return INVALID;

  const [[split], [tx]] = await Promise.all([
    db
      .select({
        owed: sql<number>`${splits.expectedBack} - coalesce((select sum(${splitSettlements.amount}) from ${splitSettlements} where ${splitSettlements.splitId} = ${splits.id}), 0)`.mapWith(Number),
      })
      .from(splits)
      .where(eq(splits.id, input.data.splitId)),
    db
      .select({ amount: transactions.amount, kind: transactions.kind, used: usedElsewhere(null) })
      .from(transactions)
      .where(eq(transactions.id, input.data.transactionId)),
  ]);
  if (!split || !tx) return { ok: false, message: "Divisão ou transação não encontrada" };
  if (tx.amount <= 0 || tx.kind === "transfer") return { ok: false, message: "Só entradas abatem a despesa" };
  if (tx.used >= tx.amount) return { ok: false, message: "Essa entrada já foi usada inteira em outros acertos" };
  const amount = defaultSettlement(tx.amount - tx.used, split.owed);
  if (amount <= 0) return { ok: false, message: "Essa divisão já foi acertada" };

  const whole = tx.used + amount === tx.amount;
  await db.batch([
    db.insert(splitSettlements).values({ ...input.data, amount }).onConflictDoNothing(),
    ...(whole ? [db.update(transactions).set({ categoryId: null }).where(eq(transactions.id, input.data.transactionId))] : []),
  ]);
  invalidate(FINANCE);
  refresh();
  return { ok: true };
}

/** Review: "not the settlement of these splits". Remembered, so it isn't asked again. */
export async function rejectSettlement(transactionId: string, splitIds: string[]): Promise<Result> {
  await requireSession();
  const input = z
    .object({ transactionId: z.uuid(), splitIds: z.array(z.uuid()).min(1).max(20) })
    .safeParse({ transactionId, splitIds });
  if (!input.success) return INVALID;
  await db
    .insert(splitRejections)
    .values(input.data.splitIds.map((splitId) => ({ transactionId: input.data.transactionId, splitId })))
    .onConflictDoNothing();
  invalidate(FINANCE);
  refresh();
  return { ok: true };
}
