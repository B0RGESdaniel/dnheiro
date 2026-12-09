import "server-only";
import { and, eq, gte, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, projectRejections, projects, transactions } from "@/db/schema";
import { reviewColumns } from "@/features/review/columns";
import { rejectionKey, suggestProjects, type ProjectRule, type ProjectSuggestion } from "./suggest";

/** Projects whose review rule is on. */
const withRule = and(isNull(projects.completedOn), isNotNull(projects.matchType));

/**
 * Transactions the active projects' review rules ask about, with the transactions and projects
 * to show them. One trip: the oldest rule start is a subquery. Derived: nothing is stored.
 */
export async function previewProjectSuggestions() {
  const [rows, candidates, rejections] = await Promise.all([
    db
      .select({
        projectId: projects.id,
        name: projects.name,
        color: projects.color,
        matchType: projects.matchType,
        pattern: projects.pattern,
        direction: projects.matchDirection,
        since: projects.matchSince,
      })
      .from(projects)
      .where(withRule),
    db
      .select({ ...reviewColumns, normalizedDescription: transactions.normalizedDescription })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          isNull(transactions.projectId),
          ne(transactions.kind, "transfer"),
          // No rule: null, so nothing.
          gte(transactions.date, sql`(select min(${projects.matchSince}) from ${projects} where ${withRule})`),
        ),
      ),
    db
      .select({ transactionId: projectRejections.transactionId, projectId: projectRejections.projectId })
      .from(projectRejections)
      .where(inArray(projectRejections.projectId, db.select({ id: projects.id }).from(projects).where(withRule))),
  ]);
  const rules = rows.flatMap((r): ProjectRule[] =>
    r.matchType && r.pattern && r.since ? [{ ...r, matchType: r.matchType, pattern: r.pattern, since: r.since }] : [],
  );
  const suggestions: ProjectSuggestion[] =
    rules.length === 0 ? [] : suggestProjects(rules, candidates, new Set(rejections.map((r) => rejectionKey(r.transactionId, r.projectId))));
  return {
    suggestions,
    transactions: new Map(candidates.map((c) => [c.id, c])),
    projects: new Map(rows.map((r) => [r.projectId, { id: r.projectId, name: r.name, color: r.color }])),
  };
}
