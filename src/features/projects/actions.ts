"use server";

import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { investmentProjects, projectItems, projectRejections, projects, transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { zodFailure, type ActionResult as FormResult } from "@/lib/action-result";
import {
  projectInputSchema,
  projectItemSchema,
  projectRuleSchema,
  type ProjectItemFormValues,
  type ProjectFormState,
  type ProjectFormValues,
  type ProjectRuleFormValues,
} from "./schema";

const DUPLICATE: FormResult<keyof ProjectFormValues> = {
  ok: false,
  fieldErrors: { name: "Já existe um projeto com esse nome" },
};

/** Creates a project, or updates the one with `id`. */
export async function saveProject(values: ProjectFormValues, id?: string): Promise<FormResult<keyof ProjectFormValues>> {
  await requireSession();
  const parsed = projectInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Projeto inválido" };

  // The manual amount is dated whenever it's saved; without a pot there is nothing to keep by hand.
  const input = parsed.data.targetAmount === null ? { ...parsed.data, savedManual: 0 } : parsed.data;
  const data = { ...input, savedUpdatedAt: new Date() };
  try {
    if (target) {
      const updated = await db.update(projects).set(data).where(eq(projects.id, target.data)).returning({ id: projects.id });
      if (updated.length === 0) return { ok: false, message: "Projeto não encontrado" };
    } else {
      await db.insert(projects).values(data);
    }
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE;
    throw error;
  }
  refresh();
  return { ok: true };
}

/** Archived projects keep their transactions but leave the pickers. */
export async function setProjectArchived(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  await requireSession();
  const input = z
    .object({ id: z.uuid(), archived: z.enum(["true", "false"]).transform((v) => v === "true") })
    .safeParse({ id: formData.get("id"), archived: formData.get("archived") });
  if (!input.success) return { ok: false, message: "Projeto inválido" };

  await db.update(projects).set({ archived: input.data.archived }).where(eq(projects.id, input.data.id));
  refresh();
  return { ok: true };
}

/** Its transactions stay, without a project (FK action). */
export async function deleteProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Projeto inválido" };

  await db.delete(projects).where(eq(projects.id, id.data));
  refresh();
  return { ok: true, message: "Projeto excluído" };
}

export async function saveProjectRule(
  projectId: string,
  values: ProjectRuleFormValues,
): Promise<FormResult<keyof ProjectRuleFormValues>> {
  await requireSession();
  const id = z.uuid().safeParse(projectId);
  if (!id.success) return { ok: false, message: "Projeto inválido" };
  const parsed = projectRuleSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);

  const { matchType, pattern, direction, since } = parsed.data;
  await db
    .update(projects)
    .set({ matchType, pattern, matchDirection: direction === "any" ? null : direction, matchSince: since })
    .where(eq(projects.id, id.data));
  refresh();
  return { ok: true };
}

export async function removeProjectRule(projectId: string): Promise<FormResult> {
  await requireSession();
  const id = z.uuid().safeParse(projectId);
  if (!id.success) return { ok: false, message: "Projeto inválido" };
  await db
    .update(projects)
    .set({ matchType: null, pattern: null, matchDirection: null, matchSince: null })
    .where(eq(projects.id, id.data));
  refresh();
  return { ok: true };
}

export type ActionResult = { ok: true } | { ok: false; message: string };

const decisionSchema = z.object({ transactionId: z.uuid(), projectIds: z.array(z.uuid()).min(1).max(20) });

/** Inbox: "yes, it's part of this project". Never replaces a project set in the meantime. */
export async function acceptProjectSuggestion(transactionId: string, projectId: string): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ transactionId: z.uuid(), projectId: z.uuid() }).safeParse({ transactionId, projectId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const updated = await db
    .update(transactions)
    .set({ projectId: input.data.projectId })
    .where(and(eq(transactions.id, input.data.transactionId), isNull(transactions.projectId)))
    .returning({ id: transactions.id });
  refresh();
  return updated.length > 0 ? { ok: true } : { ok: false, message: "A transação já está em um projeto" };
}

/** Inbox: "not part of these projects". Remembered, so the rules don't ask again. */
export async function rejectProjectSuggestion(transactionId: string, projectIds: string[]): Promise<ActionResult> {
  await requireSession();
  const input = decisionSchema.safeParse({ transactionId, projectIds });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  await db
    .insert(projectRejections)
    .values(input.data.projectIds.map((projectId) => ({ transactionId: input.data.transactionId, projectId })))
    .onConflictDoNothing();
  refresh();
  return { ok: true };
}

/** Which project's pot an investment belongs to; null records "not for any project" (the Inbox stops asking). */
export async function setInvestmentProject(investmentId: string, projectId: string | null): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ investmentId: z.uuid(), projectId: z.uuid().nullable() }).safeParse({ investmentId, projectId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  await db
    .insert(investmentProjects)
    .values(input.data)
    .onConflictDoUpdate({ target: investmentProjects.investmentId, set: { projectId: input.data.projectId } });
  refresh();
  return { ok: true };
}

/** Creates an item in the project, or updates the item with `id`. */
export async function saveProjectItem(
  projectId: string,
  values: ProjectItemFormValues,
  id?: string,
): Promise<FormResult<keyof ProjectItemFormValues>> {
  await requireSession();
  const project = z.uuid().safeParse(projectId);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (!project.success || (target && !target.success)) return { ok: false, message: "Item inválido" };
  const parsed = projectItemSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);

  if (target) {
    const updated = await db
      .update(projectItems)
      .set(parsed.data)
      .where(and(eq(projectItems.id, target.data), eq(projectItems.projectId, project.data)))
      .returning({ id: projectItems.id });
    if (updated.length === 0) return { ok: false, message: "Item não encontrado" };
  } else {
    await db.insert(projectItems).values({ ...parsed.data, projectId: project.data });
  }
  refresh();
  return { ok: true };
}

export async function deleteProjectItem(id: string): Promise<ActionResult> {
  await requireSession();
  const target = z.uuid().safeParse(id);
  if (!target.success) return { ok: false, message: "Item inválido" };
  await db.delete(projectItems).where(eq(projectItems.id, target.data));
  refresh();
  return { ok: true };
}

/** Marks an item paid by one of its project's transactions, or unpaid (null). */
export async function setProjectItemPaid(itemId: string, transactionId: string | null): Promise<ActionResult> {
  await requireSession();
  const input = z.object({ itemId: z.uuid(), transactionId: z.uuid().nullable() }).safeParse({ itemId, transactionId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  if (input.data.transactionId) {
    const [item] = await db.select({ projectId: projectItems.projectId }).from(projectItems).where(eq(projectItems.id, input.data.itemId));
    const [tx] = await db
      .select({ projectId: transactions.projectId })
      .from(transactions)
      .where(eq(transactions.id, input.data.transactionId));
    if (!item || !tx || tx.projectId !== item.projectId) return { ok: false, message: "A transação não é deste projeto" };
  }
  await db.update(projectItems).set({ transactionId: input.data.transactionId }).where(eq(projectItems.id, input.data.itemId));
  refresh();
  return { ok: true };
}
