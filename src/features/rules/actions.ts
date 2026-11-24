"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { categoryRules, transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { applyRules, compileRules, validatePattern, type MatchType } from "./engine";
import { loadCompiledRules } from "./queries";
import { ruleInputSchema, type PatternTestResult, type RuleFormInput, type RuleFormState } from "./schema";

const EXAMPLES = 5;
const UPDATE_CHUNK = 500;

function parseForm(formData: FormData) {
  return ruleInputSchema.safeParse({
    matchType: formData.get("matchType"),
    pattern: formData.get("pattern"),
    target: formData.get("target"),
    priority: formData.get("priority") || "0",
  });
}

function errorState(error: z.ZodError): RuleFormState {
  const { fieldErrors } = z.flattenError(error) as { fieldErrors: Partial<Record<keyof RuleFormInput, string[]>> };
  return {
    ok: false,
    fieldErrors: {
      matchType: fieldErrors.matchType?.[0],
      pattern: fieldErrors.pattern?.[0],
      target: fieldErrors.target?.[0],
      priority: fieldErrors.priority?.[0],
    },
  };
}

export async function createRule(_prev: RuleFormState, formData: FormData): Promise<RuleFormState> {
  await requireSession();
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);

  await db.insert(categoryRules).values(parsed.data);
  refresh();
  return { ok: true, message: "Regra criada" };
}

export async function updateRule(_prev: RuleFormState, formData: FormData): Promise<RuleFormState> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { ok: false, message: "Regra inválida" };
  const parsed = parseForm(formData);
  if (!parsed.success) return errorState(parsed.error);

  const updated = await db
    .update(categoryRules)
    .set(parsed.data)
    .where(eq(categoryRules.id, id.data))
    .returning({ id: categoryRules.id });
  if (updated.length === 0) return { ok: false, message: "Regra não encontrada" };
  refresh();
  return { ok: true, message: "Regra atualizada" };
}

export async function deleteRule(formData: FormData): Promise<void> {
  await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  await db.delete(categoryRules).where(eq(categoryRules.id, id.data));
  refresh();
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
