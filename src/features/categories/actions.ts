"use server";

import { eq, max } from "drizzle-orm";
import { refresh } from "next/cache";
import { SETUP, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { categories, categoryGroups } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { categoryInputSchema, groupInputSchema, type CategoryFormValues, type GroupFormValues } from "./schema";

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
  if (parsed.data.groupId) {
    const [group] = await db.select({ id: categoryGroups.id }).from(categoryGroups).where(eq(categoryGroups.id, parsed.data.groupId));
    if (!group) return { ok: false, fieldErrors: { groupId: "Grupo não encontrado" } };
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
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Transactions become uncategorized; the category's rules and budget are removed (FK actions). */
export async function deleteCategory(categoryId: string): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(categoryId);
  if (!id.success) return { ok: false, message: "Categoria inválida" };

  await db.delete(categories).where(eq(categories.id, id.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

const DUPLICATE_GROUP: ActionResult<keyof GroupFormValues> = {
  ok: false,
  fieldErrors: { name: "Já existe um grupo com esse nome" },
};

/** Creates a group (last in the list), or updates the one with `id`. */
export async function saveGroup(values: GroupFormValues, id?: string): Promise<ActionResult<keyof GroupFormValues>> {
  await requireSession();
  const parsed = groupInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Grupo inválido" };
  try {
    if (target) {
      const updated = await db.update(categoryGroups).set(parsed.data).where(eq(categoryGroups.id, target.data)).returning({ id: categoryGroups.id });
      if (updated.length === 0) return { ok: false, message: "Grupo não encontrado" };
    } else {
      const [last] = await db.select({ position: max(categoryGroups.position) }).from(categoryGroups);
      await db.insert(categoryGroups).values({ ...parsed.data, position: (last?.position ?? -1) + 1 });
    }
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE_GROUP;
    throw error;
  }
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Its categories become ungrouped (FK action), keeping their budgets. */
export async function deleteGroup(groupId: string): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(groupId);
  if (!id.success) return { ok: false, message: "Grupo inválido" };
  await db.delete(categoryGroups).where(eq(categoryGroups.id, id.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Puts a category in a group, or takes it out (`groupId` null). */
export async function moveToGroup(categoryId: string, groupId: string | null): Promise<ActionResult> {
  await requireSession();
  const category = z.uuid().safeParse(categoryId);
  const group = z.uuid().nullable().safeParse(groupId);
  if (!category.success || !group.success) return { ok: false, message: "Valor inválido" };
  try {
    await db.update(categories).set({ groupId: group.data }).where(eq(categories.id, category.data));
  } catch {
    return { ok: false, message: "Grupo não encontrado" };
  }
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

/** Takes a category out of spending, income and the budget, or puts it back. */
export async function setExcluded(categoryId: string, excluded: boolean): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(categoryId);
  if (!id.success) return { ok: false, message: "Categoria inválida" };
  await db.update(categories).set({ excluded }).where(eq(categories.id, id.data));
  invalidate(SETUP);
  refresh();
  return { ok: true };
}
