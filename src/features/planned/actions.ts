"use server";

import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { plannedEntries } from "@/db/schema";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { plannedExpenseSchema, type PlannedExpenseFormValues } from "./schema";

/** Creates a planned expense, or updates the one with `id`. */
export async function savePlannedExpense(
  values: PlannedExpenseFormValues,
  id?: string,
): Promise<ActionResult<keyof PlannedExpenseFormValues>> {
  await requireSession();
  const parsed = plannedExpenseSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Gasto inválido" };

  const row = { ...parsed.data, direction: "out" as const };
  if (target) {
    const updated = await db.update(plannedEntries).set(row).where(eq(plannedEntries.id, target.data)).returning({ id: plannedEntries.id });
    if (updated.length === 0) return { ok: false, message: "Gasto não encontrado" };
  } else {
    await db.insert(plannedEntries).values(row);
  }
  refresh();
  return { ok: true };
}

export async function deletePlannedExpense(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Gasto inválido" };
  await db.delete(plannedEntries).where(eq(plannedEntries.id, target.data));
  refresh();
  return { ok: true };
}

/** Links the purchase that paid a planned expense: from then on the purchase counts, not the plan. */
export async function linkPlannedExpense(id: string, transactionId: string): Promise<ActionResult> {
  await requireSession();
  const ids = z.tuple([z.uuid(), z.uuid()]).safeParse([id, transactionId]);
  if (!ids.success) return { ok: false, message: "Vínculo inválido" };
  try {
    const updated = await db
      .update(plannedEntries)
      .set({ transactionId: ids.data[1] })
      .where(and(eq(plannedEntries.id, ids.data[0]), isNull(plannedEntries.transactionId)))
      .returning({ id: plannedEntries.id });
    if (updated.length === 0) return { ok: false, message: "Gasto não encontrado ou já vinculado" };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, message: "Essa compra já está vinculada a outro gasto" };
    throw error;
  }
  refresh();
  return { ok: true };
}
