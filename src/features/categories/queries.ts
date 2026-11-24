import "server-only";
import { asc, count, eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { categories, categoryRules, transactions } from "@/db/schema";

export type CategoryListItem = {
  id: string;
  name: string;
  color: string;
  transactionCount: number;
  ruleCount: number;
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
    .select({ categoryId: categoryRules.categoryId, n: count().as("rule_n") })
    .from(categoryRules)
    .groupBy(categoryRules.categoryId)
    .as("rule_counts");

  return db
    .select({
      id: categories.id,
      name: categories.name,
      color: categories.color,
      transactionCount: sql<number>`coalesce(${txCounts.n}, 0)::int`,
      ruleCount: sql<number>`coalesce(${ruleCounts.n}, 0)::int`,
    })
    .from(categories)
    .leftJoin(txCounts, eq(txCounts.categoryId, categories.id))
    .leftJoin(ruleCounts, eq(ruleCounts.categoryId, categories.id))
    .orderBy(asc(categories.name));
});
