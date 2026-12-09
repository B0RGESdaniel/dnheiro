"use server";

import { and, eq, gt, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { refresh } from "next/cache";
import { FINANCE, invalidate } from "@/lib/cache";
import { z } from "zod";
import { db } from "@/db";
import { transactions } from "@/db/schema";
import { matchRule } from "@/features/rules/engine";
import { loadCompiledRules } from "@/features/rules/queries";
import { suggestPattern } from "@/features/rules/suggest-pattern";
import { requireSession } from "@/lib/session";
import { unpairTransfers } from "@/features/transfers/service";
import { parseFilters } from "./filters";
import { TRANSACTION_KINDS, type TransactionKind } from "./kind";
import { transactionsWhere } from "./queries";

/** A rule to offer after a manual edit: the pattern and the rule form's target (a category id, "transfer" or "income"). */
export type RuleSuggestion = { pattern: string; target: string };

export type SetCategoryResult = { ok: true; suggestion: RuleSuggestion | null } | { ok: false; message: string };

/** A manual edit is a decision: the transaction leaves Revisão (the first review time is kept). */
const reviewed = { reviewedAt: sql`coalesce(${transactions.reviewedAt}, now())` };

const setCategorySchema = z.object({ id: z.uuid(), categoryId: z.uuid().nullable() });

/** Picking a category makes income regular again (income has no category). */
const regularIfIncome = { kind: sql`case when ${transactions.kind} = 'income' then 'regular' else ${transactions.kind} end` };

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
    .set({ categoryId: input.data.categoryId, ...(input.data.categoryId ? regularIfIncome : {}), ...reviewed })
    .where(eq(transactions.id, input.data.id))
    .returning({ normalizedDescription: transactions.normalizedDescription });
  if (!updated) return { ok: false, message: "Transação não encontrada" };
  invalidate(FINANCE);
  refresh();

  if (!input.data.categoryId) return { ok: true, suggestion: null };
  const current = matchRule(updated.normalizedDescription, await loadCompiledRules());
  if (current?.categoryId === input.data.categoryId) return { ok: true, suggestion: null };

  const pattern = suggestPattern(updated.normalizedDescription);
  return { ok: true, suggestion: pattern ? { pattern, target: input.data.categoryId } : null };
}

/**
 * What setting `kind` writes, and which rows may take it: income drops the category and is only
 * for inflows; bill payments stay transfers (managed in the card's bills).
 */
function kindChange(kind: TransactionKind): { set: { kind: TransactionKind; categoryId?: null }; allowed: SQL | undefined } {
  return {
    set: kind === "income" ? { kind, categoryId: null } : { kind },
    allowed: and(isNull(transactions.paymentForBillId), kind === "income" ? gt(transactions.amount, 0) : undefined),
  };
}

/** Sets the kind by hand. Marking transfer or income suggests a rule unless one already does it, as with the category. */
export async function setTransactionKind(id: string, kind: TransactionKind): Promise<{ ok: boolean; suggestion: RuleSuggestion | null }> {
  await requireSession();
  const input = z.object({ id: z.uuid(), kind: z.enum(TRANSACTION_KINDS) }).safeParse({ id, kind });
  if (!input.success) return { ok: false, suggestion: null };

  // A detected pair is undone on both legs and not detected again.
  if (input.data.kind !== "transfer") await unpairTransfers([input.data.id]);
  const { set, allowed } = kindChange(input.data.kind);
  const updated = await db
    .update(transactions)
    .set({ ...set, ...reviewed })
    .where(and(eq(transactions.id, input.data.id), allowed))
    .returning({ normalizedDescription: transactions.normalizedDescription });
  invalidate(FINANCE);
  refresh();
  const [row] = updated;
  if (!row) return { ok: false, suggestion: null };
  if (input.data.kind === "regular") return { ok: true, suggestion: null };
  const current = matchRule(row.normalizedDescription, await loadCompiledRules());
  if (current?.action === input.data.kind) return { ok: true, suggestion: null };

  const pattern = suggestPattern(row.normalizedDescription);
  return { ok: true, suggestion: pattern ? { pattern, target: input.data.kind } : null };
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
  invalidate(FINANCE);
  refresh();
  return { ok: updated.length > 0 };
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
  invalidate(FINANCE);
  refresh();
  return { ok: true, confirmed: confirmed.length };
}

/** Back to Revisão, as if new. Answered questions stay answered (their decisions are stored). */
export async function markUnreviewed(ids: string[]): Promise<{ ok: true; reopened: number } | { ok: false; message: string }> {
  await requireSession();
  const input = z.array(z.uuid()).min(1).max(MAX_BULK_IDS).safeParse(ids);
  if (!input.success) return { ok: false, message: "Dados inválidos" };
  const reopened = await db
    .update(transactions)
    .set({ reviewedAt: null })
    .where(and(inArray(transactions.id, input.data), isNotNull(transactions.reviewedAt)))
    .returning({ id: transactions.id });
  invalidate(FINANCE);
  refresh();
  return { ok: true, reopened: reopened.length };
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
      kind: z.enum(TRANSACTION_KINDS).optional(),
    })
    .refine((c) => c.categoryId !== undefined || c.projectId !== undefined || c.kind !== undefined),
});

export type BulkTarget = z.infer<typeof bulkSchema>["target"];
export type BulkChange = z.infer<typeof bulkSchema>["change"];
export type BulkResult = { ok: true; updated: number } | { ok: false; message: string };

/**
 * Applies the selection bar's changes (category, project, kind) to many transactions in one save.
 * The kind goes last and wins over the category: income drops it. Bill payments keep their kind:
 * it is managed on the bills page, as in the panel.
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
        ...(c.categoryId !== undefined ? { categoryId: c.categoryId, ...(c.categoryId ? regularIfIncome : {}), ...reviewed } : {}),
        ...(c.projectId !== undefined ? { projectId: c.projectId } : {}),
      })
      .where(scope)
      .returning({ id: transactions.id });
    rows.forEach((r) => touched.add(r.id));
  }

  if (c.kind !== undefined) {
    const { set, allowed } = kindChange(c.kind);
    if (c.kind !== "transfer") {
      const paired = await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(scope, allowed, isNotNull(transactions.transferPeerId)));
      await unpairTransfers(paired.map((p) => p.id));
    }
    const rows = await db
      .update(transactions)
      .set({ ...set, ...reviewed })
      .where(and(scope, allowed))
      .returning({ id: transactions.id });
    rows.forEach((r) => touched.add(r.id));
  }

  invalidate(FINANCE);

  refresh();
  return { ok: true, updated: touched.size };
}
