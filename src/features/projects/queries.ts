import "server-only";
import { and, asc, count, isNotNull, not, sql } from "drizzle-orm";
import { cache } from "react";
import type { Direction } from "@/features/recurring/schedule";
import type { MatchType } from "@/features/rules/engine";
import type { IsoDate } from "@/lib/dates";
import { db } from "@/db";
import { projects, transactions } from "@/db/schema";
import { emptySummary, summarizeProjects, type ProjectMonthRow, type ProjectSummary } from "./summary";

export type ProjectOption = { id: string; name: string; color: string };

/** The Inbox rule, when set. */
export type ProjectRuleView = { matchType: MatchType; pattern: string; direction: Direction | null; since: IsoDate };

export type ProjectListItem = ProjectOption & { archived: boolean; rule: ProjectRuleView | null; summary: ProjectSummary };

/** Active projects, for pickers and filters. */
export const listProjectOptions = cache(async (): Promise<ProjectOption[]> =>
  db
    .select({ id: projects.id, name: projects.name, color: projects.color })
    .from(projects)
    .where(not(projects.archived))
    .orderBy(asc(projects.name)),
);

/** Every project with its totals; transfers don't count, as everywhere else. */
export async function listProjects(): Promise<ProjectListItem[]> {
  const month = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;
  const [rows, monthly] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        color: projects.color,
        archived: projects.archived,
        matchType: projects.matchType,
        pattern: projects.pattern,
        direction: projects.matchDirection,
        since: projects.matchSince,
      })
      .from(projects)
      .orderBy(asc(projects.archived), asc(projects.name)),
    db
      .select({
        projectId: sql<string>`${transactions.projectId}`,
        month,
        income: sql<number>`coalesce(sum(${transactions.amount}) filter (where ${transactions.amount} > 0), 0)::bigint`,
        expense: sql<number>`coalesce(sum(${transactions.amount}) filter (where ${transactions.amount} < 0), 0)::bigint`,
        count: count(),
      })
      .from(transactions)
      .where(and(isNotNull(transactions.projectId), not(transactions.isTransfer)))
      .groupBy(transactions.projectId, month),
  ]);

  const summaries = summarizeProjects(
    monthly.map((r): ProjectMonthRow => ({ ...r, income: Number(r.income), expense: Number(r.expense) })),
  );
  return rows.map(({ matchType, pattern, direction, since, ...p }) => ({
    ...p,
    rule: matchType && pattern && since ? { matchType, pattern, direction, since } : null,
    summary: summaries.get(p.id) ?? emptySummary(),
  }));
}
