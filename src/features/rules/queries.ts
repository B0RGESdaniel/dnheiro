import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { categories, categoryRules } from "@/db/schema";
import { compileRules, type CompiledRule, type MatchType, type RuleAction } from "./engine";

export async function loadCompiledRules(): Promise<CompiledRule[]> {
  return compileRules(await db.select().from(categoryRules));
}

export type RuleListItem = {
  id: string;
  matchType: MatchType;
  pattern: string;
  priority: number;
  action: RuleAction;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
};

/** In evaluation order: priority desc, then oldest first (same as compileRules). */
export const listRules = cached(async (_key: CacheKey): Promise<RuleListItem[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({
      id: categoryRules.id,
      matchType: categoryRules.matchType,
      pattern: categoryRules.pattern,
      priority: categoryRules.priority,
      action: categoryRules.action,
      categoryId: categoryRules.categoryId,
      categoryName: categories.name,
      categoryColor: categories.color,
    })
    .from(categoryRules)
    .leftJoin(categories, eq(categories.id, categoryRules.categoryId))
    .orderBy(desc(categoryRules.priority), asc(categoryRules.createdAt));
});
