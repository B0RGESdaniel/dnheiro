import "server-only";
import { and, asc, count, isNotNull, not, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { projects, transactions } from "@/db/schema";
import { emptySummary, summarizeProjects, type ProjectMonthRow, type ProjectSummary } from "./summary";

export type ProjectOption = { id: string; name: string; color: string };

export type ProjectListItem = ProjectOption & { archived: boolean; summary: ProjectSummary };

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
      .select({ id: projects.id, name: projects.name, color: projects.color, archived: projects.archived })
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
  return rows.map((p) => ({ ...p, summary: summaries.get(p.id) ?? emptySummary() }));
}
