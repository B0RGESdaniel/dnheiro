"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { categoryRules, transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";
import { categorize, compileRules, validatePattern, type MatchType } from "./engine";
import { loadCompiledRules } from "./queries";
import { ruleInputSchema, type PatternTestResult, type RuleFormInput, type RuleFormState } from "./schema";

const EXAMPLES = 5;
const UPDATE_CHUNK = 500;

function parseForm(formData: FormData) {
  return ruleInputSchema.safeParse({
    matchType: formData.get("matchType"),
    pattern: formData.get("pattern"),
    categoryId: formData.get("categoryId"),
    priority: formData.get("priority") || "0",
  });
}

function errorState(error: z.ZodError<RuleFormInput>): RuleFormState {
  const { fieldErrors } = z.flattenError(error);
  return {
    ok: false,
    fieldErrors: {
      matchType: fieldErrors.matchType?.[0],
      pattern: fieldErrors.pattern?.[0],
      categoryId: fieldErrors.categoryId?.[0],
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
    { id: "test", matchType, pattern, categoryId: "test", priority: 0, createdAt: new Date(0) },
  ]);
  const descriptions = await db
    .selectDistinct({ d: transactions.normalizedDescription })
    .from(transactions);
  const matching = descriptions.map((r) => r.d).filter((d) => rule?.test(d));
  return { ok: true, matches: matching.length, examples: matching.slice(0, EXAMPLES) };
}

export type ApplyRulesResult = { categorized: number; remaining: number } | null;

/** Categorizes transactions that have no category yet. Never touches categorized ones. */
export async function applyRulesToUncategorized(): Promise<ApplyRulesResult> {
  await requireSession();
  const rules = await loadCompiledRules();
  const uncategorized = await db
    .select({ id: transactions.id, d: transactions.normalizedDescription })
    .from(transactions)
    .where(isNull(transactions.categoryId));

  const idsByCategory = new Map<string, string[]>();
  for (const tx of uncategorized) {
    const categoryId = categorize(tx.d, rules);
    if (categoryId) idsByCategory.set(categoryId, [...(idsByCategory.get(categoryId) ?? []), tx.id]);
  }

  let categorized = 0;
  for (const [categoryId, ids] of idsByCategory) {
    for (let i = 0; i < ids.length; i += UPDATE_CHUNK) {
      const updated = await db
        .update(transactions)
        .set({ categoryId })
        // isNull again: a manual categorization in the meantime wins.
        .where(and(inArray(transactions.id, ids.slice(i, i + UPDATE_CHUNK)), isNull(transactions.categoryId)))
        .returning({ id: transactions.id });
      categorized += updated.length;
    }
  }

  refresh();
  return { categorized, remaining: uncategorized.length - categorized };
}
