import "server-only";
import { asc, count, eq, isNull, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { categories, categoryRules, recurringExpenses, transactions } from "@/db/schema";
import type { ProjectionMethod } from "@/features/forecast/forecast";
import { sortAsTree, type CategoryNode } from "./tree";

export type CategoryListItem = {
  id: string;
  name: string;
  color: string;
  projection: ProjectionMethod;
  parentId: string | null;
  transactionCount: number;
  ruleCount: number;
  /** Active recurring items whose occurrences get this category. */
  fixedNames: string[];
};

/** Every category with its parent, to roll subcategories up or label them. Deduped per request. */
export const listCategoryNodes = cache(
  async (): Promise<CategoryNode[]> =>
    db.select({ id: categories.id, name: categories.name, parentId: categories.parentId }).from(categories),
);

/** In tree order: each top-level category followed by its subcategories. */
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

  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      color: categories.color,
      projection: categories.projection,
      parentId: categories.parentId,
      transactionCount: sql<number>`coalesce(${txCounts.n}, 0)::int`,
      ruleCount: sql<number>`coalesce(${ruleCounts.n}, 0)::int`,
      fixedNames: sql<string[]>`coalesce(${fixed.names}, '{}')`,
    })
    .from(categories)
    .leftJoin(txCounts, eq(txCounts.categoryId, categories.id))
    .leftJoin(ruleCounts, eq(ruleCounts.categoryId, categories.id))
    .leftJoin(fixed, eq(fixed.categoryId, categories.id))
    .orderBy(asc(categories.name));
  return sortAsTree(rows);
});
