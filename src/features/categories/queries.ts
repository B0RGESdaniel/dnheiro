import "server-only";
import { asc, count, eq, isNull, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { categories, categoryRules, recurringExpenses, transactions } from "@/db/schema";
import type { ProjectionMethod } from "@/features/forecast/forecast";

export type CategoryListItem = {
  id: string;
  name: string;
  color: string;
  projection: ProjectionMethod;
  transactionCount: number;
  ruleCount: number;
  /** What the rules pointing here test, highest priority first; regexes as /…/. */
  rulePatterns: string[];
  /** Active fixos whose occurrences get this category. */
  fixedNames: string[];
};

export const listCategories = cache(async (): Promise<CategoryListItem[]> => {
  // Aggregated subqueries joined by category (a correlated subquery would render the
  // outer column unqualified and silently bind to the inner table).
  const txCounts = db
    .select({ categoryId: transactions.categoryId, n: count().as("tx_n") })
    .from(transactions)
    .groupBy(transactions.categoryId)
    .as("tx_counts");
  const ruleCounts = db
    .select({
      categoryId: categoryRules.categoryId,
      n: count().as("rule_n"),
      patterns: sql<string[]>`array_agg(case when ${categoryRules.matchType} = 'regex' then '/' || ${categoryRules.pattern} || '/' else ${categoryRules.pattern} end order by ${categoryRules.priority} desc, ${categoryRules.createdAt})`.as(
        "rule_patterns",
      ),
    })
    .from(categoryRules)
    .groupBy(categoryRules.categoryId)
    .as("rule_counts");
  const fixed = db
    .select({
      categoryId: recurringExpenses.categoryId,
      names: sql<string[]>`array_agg(${recurringExpenses.name} order by ${recurringExpenses.name})`.as("fixed_names"),
    })
    .from(recurringExpenses)
    .where(isNull(recurringExpenses.endedAt))
    .groupBy(recurringExpenses.categoryId)
    .as("fixed");

  return db
    .select({
      id: categories.id,
      name: categories.name,
      color: categories.color,
      projection: categories.projection,
      transactionCount: sql<number>`coalesce(${txCounts.n}, 0)::int`,
      ruleCount: sql<number>`coalesce(${ruleCounts.n}, 0)::int`,
      rulePatterns: sql<string[]>`coalesce(${ruleCounts.patterns}, '{}')`,
      fixedNames: sql<string[]>`coalesce(${fixed.names}, '{}')`,
    })
    .from(categories)
    .leftJoin(txCounts, eq(txCounts.categoryId, categories.id))
    .leftJoin(ruleCounts, eq(ruleCounts.categoryId, categories.id))
    .leftJoin(fixed, eq(fixed.categoryId, categories.id))
    .orderBy(asc(categories.name));
});
