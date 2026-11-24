"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { transactions } from "@/db/schema";
import { matchRule } from "@/features/rules/engine";
import { loadCompiledRules } from "@/features/rules/queries";
import { suggestPattern } from "@/features/rules/suggest-pattern";
import { requireSession } from "@/lib/session";

export type RuleSuggestion = { pattern: string; categoryId: string };

export type SetCategoryResult = { ok: true; suggestion: RuleSuggestion | null } | { ok: false; message: string };

const setCategorySchema = z.object({ id: z.uuid(), categoryId: z.uuid().nullable() });

/**
 * Manual recategorization. Suggests a rule unless the rules already put this
 * description in the chosen category.
 */
export async function setTransactionCategory(id: string, categoryId: string | null): Promise<SetCategoryResult> {
  await requireSession();
  const input = setCategorySchema.safeParse({ id, categoryId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };

  const [updated] = await db
    .update(transactions)
    .set({ categoryId: input.data.categoryId })
    .where(eq(transactions.id, input.data.id))
    .returning({ normalizedDescription: transactions.normalizedDescription });
  if (!updated) return { ok: false, message: "Transação não encontrada" };
  refresh();

  if (!input.data.categoryId) return { ok: true, suggestion: null };
  const current = matchRule(updated.normalizedDescription, await loadCompiledRules());
  if (current?.categoryId === input.data.categoryId) return { ok: true, suggestion: null };

  const pattern = suggestPattern(updated.normalizedDescription);
  return { ok: true, suggestion: pattern ? { pattern, categoryId: input.data.categoryId } : null };
}

export async function setTransactionTransfer(id: string, isTransfer: boolean): Promise<{ ok: boolean }> {
  await requireSession();
  const input = z.object({ id: z.uuid(), isTransfer: z.boolean() }).safeParse({ id, isTransfer });
  if (!input.success) return { ok: false };

  const updated = await db
    .update(transactions)
    .set({ isTransfer: input.data.isTransfer })
    .where(eq(transactions.id, input.data.id))
    .returning({ id: transactions.id });
  refresh();
  return { ok: updated.length > 0 };
}
