"use server";

import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { SETUP, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { goalAllocations, goalSpending, goals, investments, transactions } from "@/db/schema";
import { ownAmount } from "@/features/splits/split-sql";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { moneyText } from "@/lib/money-schema";
import { requireSession } from "@/lib/session";
import { goalSaved, partsFit, pickPartReduction } from "./goals";
import { goalInputSchema, type GoalFormValues } from "./schema";
import { recordReached } from "./service";

const uuid = z.uuid();

/** Creates a goal, or updates the one with `id`. */
export async function saveGoal(values: GoalFormValues, id?: string): Promise<ActionResult<keyof GoalFormValues>> {
  await requireSession();
  const parsed = goalInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : uuid.safeParse(id);
  if (target && !target.success) return { ok: false, message: "Meta inválida" };
  try {
    if (target) {
      const updated = await db.update(goals).set(parsed.data).where(eq(goals.id, target.data)).returning({ id: goals.id });
      if (updated.length === 0) return { ok: false, message: "Meta não encontrada" };
    } else {
      await db.insert(goals).values(parsed.data);
    }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return { ok: false, fieldErrors: { name: "Já existe uma meta com esse nome" } };
  }
  await recordReached();
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Archives a goal (its allocations stay), or brings it back. */
export async function setGoalArchived(id: string, archived: boolean): Promise<ActionResult> {
  await requireSession();
  const target = uuid.safeParse(id);
  if (!target.success) return { ok: false, message: "Meta inválida" };
  await db.update(goals).set({ archivedAt: archived ? new Date() : null }).where(eq(goals.id, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Whether the goal goes back to active when saved drops below the target after reaching it. */
export async function setReactivateOnDip(id: string, value: boolean): Promise<ActionResult> {
  await requireSession();
  const target = uuid.safeParse(id);
  if (!target.success) return { ok: false, message: "Meta inválida" };
  await db.update(goals).set({ reactivateOnDip: value }).where(eq(goals.id, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Completes a goal early: its target becomes what it has, and it is ready to spend. */
export async function completeGoal(id: string): Promise<ActionResult> {
  await requireSession();
  const target = uuid.safeParse(id);
  if (!target.success) return { ok: false, message: "Meta inválida" };
  const allocs = await db
    .select({ investmentId: goalAllocations.investmentId, amount: goalAllocations.amount, balance: investments.balance })
    .from(goalAllocations)
    .innerJoin(investments, eq(investments.id, goalAllocations.investmentId))
    .where(eq(goalAllocations.goalId, target.data));
  const saved = goalSaved(allocs, new Map(allocs.map((a) => [a.investmentId, a.balance])));
  if (saved <= 0) return { ok: false, message: "A meta ainda não tem dinheiro guardado" };
  await db.update(goals).set({ targetAmount: saved, reachedAt: new Date() }).where(eq(goals.id, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Deletes a goal: its allocations go, and the spending it paid goes back to the budget. */
export async function deleteGoal(id: string): Promise<ActionResult> {
  await requireSession();
  const target = uuid.safeParse(id);
  if (!target.success) return { ok: false, message: "Meta inválida" };
  await db.delete(goals).where(eq(goals.id, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/**
 * Puts a holding in a goal: whole (null amount, follows its balance) or a part. A whole holding
 * belongs to one goal and has no parts; the parts of a holding fit in its balance.
 */
export async function allocateHolding(goalId: string, investmentId: string, amountText: string | null): Promise<ActionResult<"amount">> {
  await requireSession();
  const ids = z.object({ goalId: uuid, investmentId: uuid }).safeParse({ goalId, investmentId });
  if (!ids.success) return { ok: false, message: "Aplicação inválida" };
  let amount: number | null = null;
  if (amountText !== null) {
    const parsed = moneyText().safeParse(amountText);
    if (!parsed.success) return { ok: false, fieldErrors: { amount: parsed.error.issues[0]?.message ?? "Valor inválido" } };
    amount = parsed.data;
  }
  const [holding] = await db.select({ balance: investments.balance }).from(investments).where(eq(investments.id, ids.data.investmentId));
  if (!holding) return { ok: false, message: "Aplicação não encontrada" };
  const others = await db
    .select({ amount: goalAllocations.amount })
    .from(goalAllocations)
    .where(and(eq(goalAllocations.investmentId, ids.data.investmentId), ne(goalAllocations.goalId, ids.data.goalId)));
  if (others.some((o) => o.amount === null)) return { ok: false, message: "Essa aplicação inteira já é de outra meta" };
  if (amount === null && others.length > 0) return { ok: false, message: "Parte dessa aplicação já é de outra meta: aloque uma parte" };
  if (amount !== null && !partsFit(holding.balance, others.map((o) => o.amount ?? 0), amount)) {
    return { ok: false, fieldErrors: { amount: "As partes passam do saldo da aplicação" } };
  }
  await db.batch([
    db
      .insert(goalAllocations)
      .values({ goalId: ids.data.goalId, investmentId: ids.data.investmentId, amount })
      .onConflictDoUpdate({ target: [goalAllocations.goalId, goalAllocations.investmentId], set: { amount } }),
    db.update(investments).set({ goalReviewedAt: new Date() }).where(eq(investments.id, ids.data.investmentId)),
  ]);
  await recordReached();
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

export async function removeAllocation(allocationId: string): Promise<ActionResult> {
  await requireSession();
  const target = uuid.safeParse(allocationId);
  if (!target.success) return { ok: false, message: "Alocação inválida" };
  await db.delete(goalAllocations).where(eq(goalAllocations.id, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Leaves a new holding without a goal: it stops showing as new. */
export async function dismissHolding(investmentId: string): Promise<ActionResult> {
  await requireSession();
  const target = uuid.safeParse(investmentId);
  if (!target.success) return { ok: false, message: "Aplicação inválida" };
  await db.update(investments).set({ goalReviewedAt: new Date() }).where(eq(investments.id, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/**
 * Sets the goal that paid an expense (null = none, back to the budget). A goal with a whole holding
 * gets it "a resgatar"; one made only of parts has a part lowered at once, given back when the
 * assignment changes. Marks the transaction reviewed.
 */
export async function assignSpending(transactionId: string, goalId: string | null): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ transactionId: uuid, goalId: uuid.nullable() }).safeParse({ transactionId, goalId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const [tx] = await db
    .select({ kind: transactions.kind, own: sql<number>`${ownAmount}`.mapWith(Number) })
    .from(transactions)
    .where(eq(transactions.id, input.data.transactionId));
  if (!tx) return { ok: false, message: "Transação não encontrada" };
  if (input.data.goalId && (tx.kind !== "regular" || tx.own >= 0)) return { ok: false, message: "Só um gasto pode ser pago por uma meta" };

  const [previous] = await db.select().from(goalSpending).where(eq(goalSpending.transactionId, input.data.transactionId));
  const giveBack =
    previous?.reducedAllocationId && previous.reducedAmount
      ? [
          db
            .update(goalAllocations)
            .set({ amount: sql`${goalAllocations.amount} + ${previous.reducedAmount}` })
            .where(eq(goalAllocations.id, previous.reducedAllocationId)),
        ]
      : [];
  const clear = db.delete(goalSpending).where(eq(goalSpending.transactionId, input.data.transactionId));
  const reviewed = db.update(transactions).set({ reviewedAt: new Date() }).where(and(eq(transactions.id, input.data.transactionId), isNull(transactions.reviewedAt)));

  if (!input.data.goalId) {
    await db.batch([clear, ...giveBack, reviewed]);
  } else {
    const allocs = await db
      .select({ id: goalAllocations.id, amount: goalAllocations.amount })
      .from(goalAllocations)
      .where(eq(goalAllocations.goalId, input.data.goalId));
    // A part given back above is still at its lowered amount here: count it back before choosing.
    const parts = allocs
      .filter((a): a is { id: string; amount: number } => a.amount !== null)
      .map((a) => (a.id === previous?.reducedAllocationId ? { ...a, amount: a.amount + (previous.reducedAmount ?? 0) } : a));
    const reduction = allocs.some((a) => a.amount === null) ? null : pickPartReduction(parts, -tx.own);
    await db.batch([
      clear,
      ...giveBack,
      db.insert(goalSpending).values({
        transactionId: input.data.transactionId,
        goalId: input.data.goalId,
        reducedAllocationId: reduction?.part.id ?? null,
        reducedAmount: reduction?.reduce ?? null,
      }),
      ...(reduction
        ? [db.update(goalAllocations).set({ amount: sql`${goalAllocations.amount} - ${reduction.reduce}` }).where(eq(goalAllocations.id, reduction.part.id))]
        : []),
      reviewed,
    ]);
  }
  await recordReached();
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** "Já resgatei": the money for this expense left the goal's holdings, even if Pluggy never showed the sell. */
export async function markWithdrawn(transactionId: string): Promise<ActionResult> {
  await requireSession();
  const target = uuid.safeParse(transactionId);
  if (!target.success) return { ok: false, message: "Transação inválida" };
  await db
    .update(goalSpending)
    .set({ withdrawn: sql`greatest(0, -(select ${ownAmount} from ${transactions} where ${transactions.id} = ${goalSpending.transactionId}))` })
    .where(eq(goalSpending.transactionId, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}
