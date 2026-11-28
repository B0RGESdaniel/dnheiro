"use server";

import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { reserves, transactions } from "@/db/schema";
import { matchRule } from "@/features/rules/engine";
import { loadCompiledRules } from "@/features/rules/queries";
import { suggestPattern } from "@/features/rules/suggest-pattern";
import { requireSession } from "@/lib/session";
import { unpairTransfers } from "@/features/transfers/service";
import { parseFilters } from "./filters";
import { transactionsWhere } from "./queries";

export type RuleSuggestion = { pattern: string; categoryId: string };

export type SetCategoryResult = { ok: true; suggestion: RuleSuggestion | null } | { ok: false; message: string };

/** A manual edit is a decision: the transaction leaves the Inbox (the first review time is kept). */
const reviewed = { reviewedAt: sql`coalesce(${transactions.reviewedAt}, now())` };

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
    .set({ categoryId: input.data.categoryId, ...reviewed })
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

  // A detected pair is undone on both legs and not detected again.
  if (!input.data.isTransfer) await unpairTransfers([input.data.id]);
  const updated = await db
    .update(transactions)
    .set({ isTransfer: input.data.isTransfer, ...reviewed })
    .where(eq(transactions.id, input.data.id))
    .returning({ id: transactions.id });
  refresh();
  return { ok: updated.length > 0 };
}

export async function setTransactionProject(id: string, projectId: string | null): Promise<{ ok: boolean }> {
  await requireSession();
  const input = z.object({ id: z.uuid(), projectId: z.uuid().nullable() }).safeParse({ id, projectId });
  if (!input.success) return { ok: false };
  const updated = await db
    .update(transactions)
    .set({ projectId: input.data.projectId, ...reviewed })
    .where(eq(transactions.id, input.data.id))
    .returning({ id: transactions.id });
  refresh();
  return { ok: updated.length > 0 };
}

/** Marks an expense as paid with a fund's money (or not): it leaves the month's spending, keeps its category and tag. */
export async function setTransactionFund(id: string, fundId: string | null): Promise<{ ok: true } | { ok: false; message: string }> {
  await requireSession();
  const input = z.object({ id: z.uuid(), fundId: z.uuid().nullable() }).safeParse({ id, fundId });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  if (input.data.fundId) {
    const [fund] = await db.select({ id: reserves.id }).from(reserves).where(eq(reserves.id, input.data.fundId));
    if (!fund) return { ok: false, message: "Fundo não encontrado" };
  }
  const updated = await db
    .update(transactions)
    .set({ paidByFundId: input.data.fundId, ...reviewed })
    .where(and(eq(transactions.id, input.data.id), lt(transactions.amount, 0)))
    .returning({ id: transactions.id });
  if (updated.length === 0) return { ok: false, message: "Só uma saída pode ser paga por um fundo" };
  refresh();
  return { ok: true };
}

/** Confirms transactions as they are. Only the ids the user saw, never "everything pending" (a sync may have brought more). */
export async function markReviewed(ids: string[]): Promise<{ ok: true; confirmed: number } | { ok: false; message: string }> {
  await requireSession();
  const input = z.array(z.uuid()).min(1).max(MAX_BULK_IDS).safeParse(ids);
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const confirmed = await db
    .update(transactions)
    .set({ reviewedAt: new Date() })
    .where(and(inArray(transactions.id, input.data), isNull(transactions.reviewedAt)))
    .returning({ id: transactions.id });
  refresh();
  return { ok: true, confirmed: confirmed.length };
}

/** Max rows picked one by one (a page has 100); "all matching" goes through the filters. */
const MAX_BULK_IDS = 1000;

const bulkSchema = z.object({
  target: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("ids"), ids: z.array(z.uuid()).min(1).max(MAX_BULK_IDS) }),
    // The transactions page query string; parsed here with the same rules as the page.
    z.object({ kind: z.literal("filters"), search: z.string().max(2000) }),
  ]),
  // Fields left out are kept as they are.
  change: z
    .object({
      categoryId: z.uuid().nullable().optional(),
      projectId: z.uuid().nullable().optional(),
      isTransfer: z.boolean().optional(),
    })
    .refine((c) => c.categoryId !== undefined || c.projectId !== undefined || c.isTransfer !== undefined),
});

export type BulkTarget = z.infer<typeof bulkSchema>["target"];
export type BulkChange = z.infer<typeof bulkSchema>["change"];
export type BulkResult = { ok: true; updated: number } | { ok: false; message: string };

/**
 * Applies the selection bar's changes (category, project, transfer) to many transactions in
 * one save. Bill payments keep their transfer flag: it is managed on the bills page, as in the
 * single-row toggle.
 */
export async function bulkUpdateTransactions(target: BulkTarget, change: BulkChange): Promise<BulkResult> {
  await requireSession();
  const input = bulkSchema.safeParse({ target, change });
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const { target: t, change: c } = input.data;

  // Resolved once: a change may move rows out of the filters before the next update runs.
  const ids =
    t.kind === "ids"
      ? t.ids
      : (
          await db
            .select({ id: transactions.id })
            .from(transactions)
            .where(transactionsWhere(parseFilters(Object.fromEntries(new URLSearchParams(t.search)))))
        ).map((r) => r.id);
  if (ids.length === 0) return { ok: true, updated: 0 };
  const scope = inArray(transactions.id, ids);
  const touched = new Set<string>();

  if (c.categoryId !== undefined || c.projectId !== undefined) {
    const rows = await db
      .update(transactions)
      .set({
        ...(c.categoryId !== undefined ? { categoryId: c.categoryId, ...reviewed } : {}),
        ...(c.projectId !== undefined ? { projectId: c.projectId } : {}),
      })
      .where(scope)
      .returning({ id: transactions.id });
    rows.forEach((r) => touched.add(r.id));
  }

  if (c.isTransfer !== undefined) {
    if (!c.isTransfer) {
      const paired = await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(scope, isNotNull(transactions.transferPeerId)));
      await unpairTransfers(paired.map((p) => p.id));
    }
    const rows = await db
      .update(transactions)
      .set({ isTransfer: c.isTransfer, ...reviewed })
      .where(and(scope, isNull(transactions.paymentForBillId)))
      .returning({ id: transactions.id });
    rows.forEach((r) => touched.add(r.id));
  }

  refresh();
  return { ok: true, updated: touched.size };
}
