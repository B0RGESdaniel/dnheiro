"use server";

import { count, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { categories } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { categoryInputSchema, type CategoryFormValues } from "./schema";
import { parentProblem } from "./tree";

const DUPLICATE: ActionResult<keyof CategoryFormValues> = {
  ok: false,
  fieldErrors: { name: "Já existe uma categoria com esse nome" },
};

/** Creates a category, or updates the one with `id`. */
export async function saveCategory(
  values: CategoryFormValues,
  id?: string,
): Promise<ActionResult<keyof CategoryFormValues>> {
  await requireSession();
  const parsed = categoryInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Categoria inválida" };
  if (parsed.data.parentId) {
    const all = await db.select({ id: categories.id, name: categories.name, parentId: categories.parentId }).from(categories);
    const problem = parentProblem(target?.data ?? null, parsed.data.parentId, all);
    if (problem) return { ok: false, fieldErrors: { parentId: problem } };
  }

  try {
    if (target) {
      const updated = await db
        .update(categories)
        .set(parsed.data)
        .where(eq(categories.id, target.data))
        .returning({ id: categories.id });
      if (updated.length === 0) return { ok: false, message: "Categoria não encontrada" };
    } else {
      await db.insert(categories).values(parsed.data);
    }
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE;
    throw error;
  }
  refresh();
  return { ok: true };
}

/**
 * Transactions become uncategorized and the category's rules are removed (FK actions). A category
 * with subcategories stays (the page doesn't offer it; the FK refuses it too).
 */
export async function deleteCategory(categoryId: string): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(categoryId);
  if (!id.success) return { ok: false, message: "Categoria inválida" };
  const [children] = await db.select({ n: count() }).from(categories).where(eq(categories.parentId, id.data));
  if ((children?.n ?? 0) > 0) return { ok: false, message: "Mova ou exclua as subcategorias antes" };

  await db.delete(categories).where(eq(categories.id, id.data));
  refresh();
  return { ok: true };
}
