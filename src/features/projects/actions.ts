"use server";

import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { projectRejections, projects, transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { projectInputSchema, projectRuleSchema, type ProjectFormState, type ProjectRuleFormState } from "./schema";

const DUPLICATE: ProjectFormState = { ok: false, fieldErrors: { name: "Já existe um projeto com esse nome" } };

function parseForm(formData: FormData) {
  return projectInputSchema.safeParse({ name: formData.get("name"), color: formData.get("color") });
}

function errorState(error: z.ZodError<z.infer<typeof projectInputSchema>>): ProjectFormState {
  const { fieldErrors } = z.flattenError(error);
  return { ok: false, fieldErrors: { name: fieldErrors.name?.[0], color: fieldErrors.color?.[0] } };
}

export async function createProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  await requireSession();
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);

  try {
    await db.insert(projects).values(parsed.data);
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE;
    throw error;
  }
  refresh();
  return { ok: true, message: "Projeto criado" };
}

export async function updateProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Projeto inválido" };
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);

  try {
    const updated = await db.update(projects).set(parsed.data).where(eq(projects.id, id.data)).returning({ id: projects.id });
    if (updated.length === 0) return { ok: false, message: "Projeto não encontrado" };
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE;
    throw error;
  }
  refresh();
  return { ok: true, message: "Projeto atualizado" };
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

export async function setProjectRule(_prev: ProjectRuleFormState, formData: FormData): Promise<ProjectRuleFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Projeto inválido" };
  const parsed = projectRuleSchema.safeParse({
    matchType: formData.get("matchType"),
    pattern: formData.get("pattern"),
    direction: formData.get("direction"),
    since: formData.get("since"),
  });
  if (!parsed.success) {
    const { fieldErrors } = z.flattenError(parsed.error);
    return {
      ok: false,
      fieldErrors: {
        matchType: fieldErrors.matchType?.[0],
        pattern: fieldErrors.pattern?.[0],
        direction: fieldErrors.direction?.[0],
        since: fieldErrors.since?.[0],
      },
    };
  }

  const { matchType, pattern, direction, since } = parsed.data;
  await db
    .update(projects)
    .set({ matchType, pattern, matchDirection: direction === "any" ? null : direction, matchSince: since })
    .where(eq(projects.id, id.data));
  refresh();
  return { ok: true, message: "Regra salva" };
}

export async function removeProjectRule(_prev: ProjectRuleFormState, formData: FormData): Promise<ProjectRuleFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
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
