import "server-only";
import { and, gte, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { projectRejections, projects, transactions } from "@/db/schema";
import { rejectionKey, suggestProjects, type ProjectRule, type ProjectSuggestion } from "./suggest";

/** Transactions the active projects' review rules ask about. Derived: nothing is stored. */
export async function previewProjectSuggestions(): Promise<ProjectSuggestion[]> {
  const rows = await db
    .select({
      projectId: projects.id,
      matchType: projects.matchType,
      pattern: projects.pattern,
      direction: projects.matchDirection,
      since: projects.matchSince,
    })
    .from(projects)
    .where(and(isNull(projects.completedOn), isNotNull(projects.matchType)));
  const rules = rows.flatMap((r): ProjectRule[] =>
    r.matchType && r.pattern && r.since ? [{ ...r, matchType: r.matchType, pattern: r.pattern, since: r.since }] : [],
  );
  if (rules.length === 0) return [];

  const since = rules.reduce((a, r) => (r.since < a ? r.since : a), rules[0]!.since);
  const [candidates, rejections] = await Promise.all([
    db
      .select({
        id: transactions.id,
        date: transactions.date,
        amount: transactions.amount,
        normalizedDescription: transactions.normalizedDescription,
      })
      .from(transactions)
      .where(and(isNull(transactions.projectId), ne(transactions.kind, "transfer"), gte(transactions.date, since))),
    db
      .select({ transactionId: projectRejections.transactionId, projectId: projectRejections.projectId })
      .from(projectRejections)
      .where(inArray(projectRejections.projectId, rules.map((r) => r.projectId))),
  ]);
  return suggestProjects(rules, candidates, new Set(rejections.map((r) => rejectionKey(r.transactionId, r.projectId))));
}
