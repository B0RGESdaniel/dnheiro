"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { projects } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { projectInputSchema, type ProjectFormState } from "./schema";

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
