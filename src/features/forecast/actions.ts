"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { plannedIncomes } from "@/db/schema";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { plannedIncomeFormSchema, plannedIncomeListSchema, type PlannedIncomeFormValues } from "./schema";

/** Creates a planned income, or updates the one with `id`. */
export async function savePlannedIncome(
  values: PlannedIncomeFormValues,
  id?: string,
): Promise<ActionResult<keyof PlannedIncomeFormValues>> {
  await requireSession();
  const parsed = plannedIncomeFormSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Entrada inválida" };

  if (target) {
    const updated = await db
      .update(plannedIncomes)
      .set(parsed.data)
      .where(eq(plannedIncomes.id, target.data))
      .returning({ id: plannedIncomes.id });
    if (updated.length === 0) return { ok: false, message: "Entrada não encontrada" };
  } else {
    await db.insert(plannedIncomes).values(parsed.data);
  }
  refresh();
  return { ok: true };
}

/** Adds several planned incomes at once (the 13th and vacation calculation). */
export async function addPlannedIncomes(entries: { month: string; name: string; amount: number }[]): Promise<ActionResult> {
  await requireSession();
  const parsed = plannedIncomeListSchema.safeParse(entries);
  if (!parsed.success) return { ok: false, message: "Entradas inválidas" };
  await db.insert(plannedIncomes).values(parsed.data);
  refresh();
  return { ok: true };
}

export async function deletePlannedIncome(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Entrada inválida" };
  await db.delete(plannedIncomes).where(eq(plannedIncomes.id, target.data));
  refresh();
  return { ok: true };
}
