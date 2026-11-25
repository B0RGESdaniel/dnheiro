"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { investmentGoals, savingsGoals } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { savedAmountSchema, savingsInputSchema, type SavingsField, type SavingsFormState } from "./schema";

const FIELDS: SavingsField[] = ["name", "targetAmount", "targetMonth", "savedAmount"];

function parseForm(formData: FormData) {
  return savingsInputSchema.safeParse({
    name: formData.get("name"),
    targetAmount: formData.get("targetAmount"),
    targetMonth: formData.get("targetMonth") ?? "",
    savedAmount: formData.get("savedAmount") || "0",
  });
}

function errorState(error: z.ZodError): SavingsFormState {
  const { fieldErrors } = z.flattenError(error) as { fieldErrors: Record<string, string[] | undefined> };
  return { ok: false, fieldErrors: Object.fromEntries(FIELDS.map((field) => [field, fieldErrors[field]?.[0]])) };
}

export async function createSavingsGoal(_prev: SavingsFormState, formData: FormData): Promise<SavingsFormState> {
  await requireSession();
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);
  await db.insert(savingsGoals).values({ ...parsed.data, savedUpdatedAt: new Date() });
  refresh();
  return { ok: true, message: "Objetivo criado" };
}

export async function updateSavingsGoal(_prev: SavingsFormState, formData: FormData): Promise<SavingsFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Objetivo inválido" };
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);
  const [current] = await db
    .select({ savedAmount: savingsGoals.savedAmount })
    .from(savingsGoals)
    .where(eq(savingsGoals.id, id.data));
  if (!current) return { ok: false, message: "Objetivo não encontrado" };
  await db
    .update(savingsGoals)
    .set({
      ...parsed.data,
      // The "updated on" date follows the saved amount only.
      ...(parsed.data.savedAmount !== current.savedAmount ? { savedUpdatedAt: new Date() } : {}),
    })
    .where(eq(savingsGoals.id, id.data));
  refresh();
  return { ok: true, message: "Alterações salvas" };
}

/** Just the amount set aside, from the goal's row. */
export async function updateSavedAmount(_prev: SavingsFormState, formData: FormData): Promise<SavingsFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Objetivo inválido" };
  const saved = savedAmountSchema.safeParse(formData.get("savedAmount"));
  if (!saved.success) return { ok: false, fieldErrors: { savedAmount: "Valor inválido" } };
  const updated = await db
    .update(savingsGoals)
    .set({ savedAmount: saved.data, savedUpdatedAt: new Date() })
    .where(eq(savingsGoals.id, id.data))
    .returning({ id: savingsGoals.id });
  if (updated.length === 0) return { ok: false, message: "Objetivo não encontrado" };
  refresh();
  return { ok: true, message: "Atualizado" };
}

export async function deleteSavingsGoal(_prev: SavingsFormState, formData: FormData): Promise<SavingsFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Objetivo inválido" };
  await db.delete(savingsGoals).where(eq(savingsGoals.id, id.data));
  refresh();
  return { ok: true, message: "Excluído" };
}

export type ActionResult = { ok: true } | { ok: false; message: string };

/** Which goal an investment belongs to; null records "not for any goal" (the Inbox stops asking). */
export async function setInvestmentGoal(investmentId: string, goalId: string | null): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ investmentId: z.uuid(), goalId: z.uuid().nullable() }).safeParse({ investmentId, goalId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const values = { investmentId: input.data.investmentId, savingsGoalId: input.data.goalId };
  await db
    .insert(investmentGoals)
    .values(values)
    .onConflictDoUpdate({ target: investmentGoals.investmentId, set: { savingsGoalId: values.savingsGoalId } });
  refresh();
  return { ok: true };
}
