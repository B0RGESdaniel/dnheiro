"use server";

import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { FINANCE, SETUP, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { projectRejections, projects, transactions } from "@/db/schema";
import { todayInSaoPaulo } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { zodFailure, type ActionResult as FormResult } from "@/lib/action-result";
import {
  projectInputSchema,
  projectRuleSchema,
  type ProjectFormState,
  type ProjectFormValues,
  type ProjectRuleFormValues,
} from "./schema";

const DUPLICATE: FormResult<keyof ProjectFormValues> = {
  ok: false,
  fieldErrors: { name: "Já existe uma tag com esse nome" },
};

/** Creates a project, or updates the one with `id`. */
export async function saveProject(values: ProjectFormValues, id?: string): Promise<FormResult<keyof ProjectFormValues>> {
  await requireSession();
  const parsed = projectInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Tag inválida" };

  const data = parsed.data;
  try {
    if (target) {
      const updated = await db.update(projects).set(data).where(eq(projects.id, target.data)).returning({ id: projects.id });
      if (updated.length === 0) return { ok: false, message: "Tag não encontrada" };
    } else {
      await db.insert(projects).values(data);
    }
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE;
    throw error;
  }
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Completed projects keep their transactions but leave the pickers and Revisão. */
export async function completeProject(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Tag inválida" };
  await db.update(projects).set({ completedOn: todayInSaoPaulo() }).where(eq(projects.id, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Back to active. */
export async function reopenProject(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Tag inválida" };
  await db.update(projects).set({ completedOn: null }).where(eq(projects.id, target.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Its transactions stay, without a project (FK action). */
export async function deleteProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Tag inválida" };

  await db.delete(projects).where(eq(projects.id, id.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

export async function saveProjectRule(
  projectId: string,
  values: ProjectRuleFormValues,
): Promise<FormResult<keyof ProjectRuleFormValues>> {
  await requireSession();
  const id = z.uuid().safeParse(projectId);
  if (!id.success) return { ok: false, message: "Tag inválida" };
  const parsed = projectRuleSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);

  const { matchType, pattern, direction, since } = parsed.data;
  await db
    .update(projects)
    .set({ matchType, pattern, matchDirection: direction === "any" ? null : direction, matchSince: since })
    .where(eq(projects.id, id.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

export async function removeProjectRule(projectId: string): Promise<FormResult> {
  await requireSession();
  const id = z.uuid().safeParse(projectId);
  if (!id.success) return { ok: false, message: "Tag inválida" };
  await db
    .update(projects)
    .set({ matchType: null, pattern: null, matchDirection: null, matchSince: null })
    .where(eq(projects.id, id.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

export type ActionResult = { ok: true } | { ok: false; message: string };

const decisionSchema = z.object({ transactionId: z.uuid(), projectIds: z.array(z.uuid()).min(1).max(20) });

/** Revisão: "yes, it's part of this project". Never replaces a project set in the meantime. */
export async function acceptProjectSuggestion(transactionId: string, projectId: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ transactionId: z.uuid(), projectId: z.uuid() }).safeParse({ transactionId, projectId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const updated = await db
    .update(transactions)
    .set({ projectId: input.data.projectId })
    .where(and(eq(transactions.id, input.data.transactionId), isNull(transactions.projectId)))
    .returning({ id: transactions.id });
  invalidate(FINANCE);
  refresh();
  return updated.length > 0 ? { ok: true } : { ok: false, message: "A transação já tem uma tag" };
}

/** Revisão: "not part of these projects". Remembered, so the rules don't ask again. */
export async function rejectProjectSuggestion(transactionId: string, projectIds: string[]): Promise<ActionResult> {
  await requireSession();
  const input = decisionSchema.safeParse({ transactionId, projectIds });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  await db
    .insert(projectRejections)
    .values(input.data.projectIds.map((projectId) => ({ transactionId: input.data.transactionId, projectId })))
    .onConflictDoNothing();
  invalidate(FINANCE);
  refresh();
  return { ok: true };
}
