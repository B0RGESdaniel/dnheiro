"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { categoryGoals } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { goalInputSchema, type GoalField, type GoalFormState } from "./schema";

const FIELDS: GoalField[] = ["categoryId", "kind", "amount"];

function parseForm(formData: FormData) {
  return goalInputSchema.safeParse({
    categoryId: formData.get("categoryId"),
    kind: formData.get("kind"),
    amount: formData.get("amount"),
  });
}

function errorState(error: z.ZodError): GoalFormState {
  const { fieldErrors } = z.flattenError(error) as { fieldErrors: Record<string, string[] | undefined> };
  return { ok: false, fieldErrors: Object.fromEntries(FIELDS.map((field) => [field, fieldErrors[field]?.[0]])) };
}

export async function createGoal(_prev: GoalFormState, formData: FormData): Promise<GoalFormState> {
  await requireSession();
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);
  try {
    await db.insert(categoryGoals).values(parsed.data);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, fieldErrors: { categoryId: "Essa categoria já tem uma meta" } };
    throw error;
  }
  refresh();
  return { ok: true, message: "Meta criada" };
}

/** The category stays: to move a goal, delete it and create another. */
export async function updateGoal(_prev: GoalFormState, formData: FormData): Promise<GoalFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Meta inválida" };
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);
  const updated = await db
    .update(categoryGoals)
    .set({ kind: parsed.data.kind, amount: parsed.data.amount })
    .where(eq(categoryGoals.id, id.data))
    .returning({ id: categoryGoals.id });
  if (updated.length === 0) return { ok: false, message: "Meta não encontrada" };
  refresh();
  return { ok: true, message: "Alterações salvas" };
}

export async function deleteGoal(_prev: GoalFormState, formData: FormData): Promise<GoalFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Meta inválida" };
  await db.delete(categoryGoals).where(eq(categoryGoals.id, id.data));
  refresh();
  return { ok: true, message: "Excluída" };
}
