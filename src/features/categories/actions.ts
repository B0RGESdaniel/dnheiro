"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { categories } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { categoryInputSchema, type CategoryFormState } from "./schema";

const DUPLICATE: CategoryFormState = { ok: false, fieldErrors: { name: "Já existe uma categoria com esse nome" } };

function parseForm(formData: FormData) {
  return categoryInputSchema.safeParse({ name: formData.get("name"), color: formData.get("color") });
}

function errorState(error: z.ZodError<z.infer<typeof categoryInputSchema>>): CategoryFormState {
  const { fieldErrors } = z.flattenError(error);
  return { ok: false, fieldErrors: { name: fieldErrors.name?.[0], color: fieldErrors.color?.[0] } };
}

export async function createCategory(_prev: CategoryFormState, formData: FormData): Promise<CategoryFormState> {
  await requireSession();
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);

  try {
    await db.insert(categories).values(parsed.data);
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE;
    throw error;
  }
  refresh();
  return { ok: true, message: "Categoria criada" };
}

export async function updateCategory(_prev: CategoryFormState, formData: FormData): Promise<CategoryFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Categoria inválida" };
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);

  try {
    const updated = await db
      .update(categories)
      .set(parsed.data)
      .where(eq(categories.id, id.data))
      .returning({ id: categories.id });
    if (updated.length === 0) return { ok: false, message: "Categoria não encontrada" };
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE;
    throw error;
  }
  refresh();
  return { ok: true, message: "Categoria atualizada" };
}

/** Transactions become uncategorized and the category's rules are removed (FK actions). */
export async function deleteCategory(_prev: CategoryFormState, formData: FormData): Promise<CategoryFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Categoria inválida" };

  await db.delete(categories).where(eq(categories.id, id.data));
  refresh();
  return { ok: true, message: "Categoria excluída" };
}
