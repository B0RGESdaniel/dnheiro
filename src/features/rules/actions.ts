"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { categoryRules, transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { applyRules, compileRules, validatePattern, type MatchType } from "./engine";
import { loadCompiledRules } from "./queries";
import { zodFailure, type ActionResult } from "@/lib/action-result";
import { ruleInputSchema, type PatternTestResult, type RuleFormValues } from "./schema";

const EXAMPLES = 5;
const UPDATE_CHUNK = 500;

/** Creates a rule, or updates the one with `id`. */
export async function saveRule(values: RuleFormValues, id?: string): Promise<ActionResult<keyof RuleFormValues>> {
  await requireSession();
  const parsed = ruleInputSchema.safeParse(values);
  if (!parsed.success) return zodFailure(parsed.error);
  const target = id === undefined ? null : z.uuid().safeParse(id);
  if (target && !target.success) return { ok: false, message: "Regra inválida" };

  if (target) {
    const updated = await db
      .update(categoryRules)
      .set(parsed.data)
      .where(eq(categoryRules.id, target.data))
      .returning({ id: categoryRules.id });
    if (updated.length === 0) return { ok: false, message: "Regra não encontrada" };
  } else {
    await db.insert(categoryRules).values(parsed.data);
  }
  refresh();
  return { ok: true };
}

export async function deleteRule(ruleId: string): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(ruleId);
  if (!id.success) return { ok: false, message: "Regra inválida" };
  await db.delete(categoryRules).where(eq(categoryRules.id, id.data));
  refresh();
  return { ok: true };
}

/** Live preview while typing a pattern: how many existing transactions it would match. */
export async function testPattern(matchType: MatchType, pattern: string): Promise<PatternTestResult> {
  await requireSession();
  const validation = validatePattern(matchType, pattern);
  if (!validation.ok) return validation;

  // Matching runs in JS (same engine as the import), not SQL: JS and Postgres regexes differ.
  const [rule] = compileRules([
    { id: "test", matchType, pattern, action: "categorize", categoryId: "test", priority: 0, createdAt: new Date(0) },
  ]);
  const descriptions = await db
    .selectDistinct({ d: transactions.normalizedDescription })
    .from(transactions);
  const matching = descriptions.map((r) => r.d).filter((d) => rule?.test(d));
  return { ok: true, matches: matching.length, examples: matching.slice(0, EXAMPLES) };
}

export type ApplyRulesResult = { categorized: number; transfers: number; remaining: number } | null;

/**
 * Applies rules to transactions with no category that aren't transfers yet.
 * Never touches categorized ones or anything already marked by hand.
 */
export async function applyRulesToUncategorized(): Promise<ApplyRulesResult> {
  await requireSession();
  const rules = await loadCompiledRules();
  const pending = await db
    .select({ id: transactions.id, d: transactions.normalizedDescription })
    .from(transactions)
    .where(and(isNull(transactions.categoryId), eq(transactions.isTransfer, false)));

  const idsByCategory = new Map<string, string[]>();
  const transferIds: string[] = [];
  for (const tx of pending) {
    const outcome = applyRules(tx.d, rules);
    if (outcome.isTransfer) transferIds.push(tx.id);
    else if (outcome.categoryId) idsByCategory.set(outcome.categoryId, [...(idsByCategory.get(outcome.categoryId) ?? []), tx.id]);
  }

  // Re-checked in the WHERE: a manual change in the meantime wins.
  const untouched = and(isNull(transactions.categoryId), eq(transactions.isTransfer, false));
  let categorized = 0;
  for (const [categoryId, ids] of idsByCategory) {
    for (let i = 0; i < ids.length; i += UPDATE_CHUNK) {
      const updated = await db
        .update(transactions)
        .set({ categoryId })
        .where(and(inArray(transactions.id, ids.slice(i, i + UPDATE_CHUNK)), untouched))
        .returning({ id: transactions.id });
      categorized += updated.length;
    }
  }
  let transfers = 0;
  for (let i = 0; i < transferIds.length; i += UPDATE_CHUNK) {
    const updated = await db
      .update(transactions)
      .set({ isTransfer: true })
      .where(and(inArray(transactions.id, transferIds.slice(i, i + UPDATE_CHUNK)), untouched))
      .returning({ id: transactions.id });
    transfers += updated.length;
  }

  refresh();
  return { categorized, transfers, remaining: pending.length - categorized - transfers };
}
