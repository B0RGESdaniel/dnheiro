"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { SETUP, invalidate } from "@/lib/cache";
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
  invalidate(SETUP);
  refresh();
  return { ok: true };
}

export async function deleteRule(ruleId: string): Promise<ActionResult> {
  await requireSession();
  const id = z.uuid().safeParse(ruleId);
  if (!id.success) return { ok: false, message: "Regra inválida" };
  await db.delete(categoryRules).where(eq(categoryRules.id, id.data));
  invalidate(SETUP);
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

export type ApplyRulesResult = { categorized: number; transfers: number; income: number; remaining: number } | null;

/**
 * Applies rules to regular transactions with no category: a category, or the kind transfer or income.
 * Never touches categorized ones or anything already marked by hand.
 */
export async function applyRulesToUncategorized(): Promise<ApplyRulesResult> {
  await requireSession();
  const rules = await loadCompiledRules();
  // Re-checked in the WHERE of each update: a manual change in the meantime wins.
  const untouched = and(isNull(transactions.categoryId), eq(transactions.kind, "regular"));
  const pending = await db
    .select({ id: transactions.id, d: transactions.normalizedDescription, amount: transactions.amount })
    .from(transactions)
    .where(untouched);

  const idsByCategory = new Map<string, string[]>();
  const idsByKind = { transfer: [] as string[], income: [] as string[] };
  for (const tx of pending) {
    const outcome = applyRules(tx.d, tx.amount, rules);
    if (outcome.kind !== "regular") idsByKind[outcome.kind].push(tx.id);
    else if (outcome.categoryId) idsByCategory.set(outcome.categoryId, [...(idsByCategory.get(outcome.categoryId) ?? []), tx.id]);
  }

  const update = async (ids: string[], set: { categoryId: string } | { kind: "transfer" | "income" }) => {
    let n = 0;
    for (let i = 0; i < ids.length; i += UPDATE_CHUNK) {
      const updated = await db
        .update(transactions)
        .set(set)
        .where(and(inArray(transactions.id, ids.slice(i, i + UPDATE_CHUNK)), untouched))
        .returning({ id: transactions.id });
      n += updated.length;
    }
    return n;
  };
  let categorized = 0;
  for (const [categoryId, ids] of idsByCategory) categorized += await update(ids, { categoryId });
  const transfers = await update(idsByKind.transfer, { kind: "transfer" });
  const income = await update(idsByKind.income, { kind: "income" });

  invalidate(SETUP);

  refresh();
  return { categorized, transfers, income, remaining: pending.length - categorized - transfers - income };
}
