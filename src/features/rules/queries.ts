import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { categories, categoryRules } from "@/db/schema";
import { compileRules, type CompiledRule, type MatchType } from "./engine";

export async function loadCompiledRules(): Promise<CompiledRule[]> {
  return compileRules(await db.select().from(categoryRules));
}

export type RuleListItem = {
  id: string;
  matchType: MatchType;
  pattern: string;
  priority: number;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
};

/** In evaluation order: priority desc, then oldest first (same as compileRules). */
export async function listRules(): Promise<RuleListItem[]> {
  return db
    .select({
      id: categoryRules.id,
      matchType: categoryRules.matchType,
      pattern: categoryRules.pattern,
      priority: categoryRules.priority,
      categoryId: categoryRules.categoryId,
      categoryName: categories.name,
      categoryColor: categories.color,
    })
    .from(categoryRules)
    .innerJoin(categories, eq(categories.id, categoryRules.categoryId))
    .orderBy(desc(categoryRules.priority), asc(categoryRules.createdAt));
}
