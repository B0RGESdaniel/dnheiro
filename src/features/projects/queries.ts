import "server-only";
import { and, asc, count, desc, eq, isNotNull, isNull, not, sql } from "drizzle-orm";
import { cache } from "react";
import type { Direction } from "@/features/recurring/schedule";
import type { MatchType } from "@/features/rules/engine";
import type { IsoDate, YearMonth } from "@/lib/dates";
import { db } from "@/db";
import { plannedEntries, projects, transactions } from "@/db/schema";
import { emptySummary, summarizeProjects, type ProjectMonthRow, type ProjectSummary } from "./summary";
import { ownAmount } from "@/features/splits/split-sql";

export type ProjectOption = { id: string; name: string; color: string };

/** The Inbox rule, when set. */
export type ProjectRuleView = { matchType: MatchType; pattern: string; direction: Direction | null; since: IsoDate };

/** A project's transaction (my part of a split). */
export type ProjectTransaction = { id: string; date: IsoDate; amount: number; description: string };

export type ProjectListItem = ProjectOption & {
  /** Set by "Concluir": out of the pickers and the suggestions. */
  completedOn: IsoDate | null;
  rule: ProjectRuleView | null;
  summary: ProjectSummary;
  /** The latest transactions, newest first. */
  recent: ProjectTransaction[];
  /** Planned expenses with the tag, not linked to a purchase yet. */
  planned: { id: string; name: string; month: YearMonth; amount: number }[];
};

/** Active projects, for pickers and filters. */
export const listProjectOptions = cache(async (): Promise<ProjectOption[]> =>
  db
    .select({ id: projects.id, name: projects.name, color: projects.color })
    .from(projects)
    .where(isNull(projects.completedOn))
    .orderBy(asc(projects.name)),
);

const RECENT = 3;

/** Every project with its totals; transfers don't count, as everywhere else. */
export function listProjects(): Promise<ProjectListItem[]> {
  return loadProjects();
}

/** One project, as in the list; null when it doesn't exist. */
export async function getProject(id: string): Promise<ProjectListItem | null> {
  const [project] = await loadProjects(id);
  return project ?? null;
}

async function loadProjects(id?: string): Promise<ProjectListItem[]> {
  const month = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;
  const [rows, monthly, recent, planned] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        color: projects.color,
        completedOn: projects.completedOn,
        matchType: projects.matchType,
        pattern: projects.pattern,
        direction: projects.matchDirection,
        since: projects.matchSince,
      })
      .from(projects)
      .where(id === undefined ? undefined : eq(projects.id, id))
      .orderBy(sql`${projects.completedOn} is not null`, desc(projects.completedOn), asc(projects.name)),
    db
      .select({
        projectId: sql<string>`${transactions.projectId}`,
        month,
        income: sql<number>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} > 0), 0)::bigint`,
        expense: sql<number>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)::bigint`,
        count: count(),
      })
      .from(transactions)
      .where(and(ofProject(id), not(transactions.isTransfer)))
      .groupBy(transactions.projectId, month),
    db
      .select({
        projectId: sql<string>`${transactions.projectId}`,
        id: transactions.id,
        date: transactions.date,
        // My part of a split: the project counts what it cost me.
        amount: sql<number>`${ownAmount}`.mapWith(Number),
        description: transactions.description,
        rank: sql<number>`row_number() over (partition by ${transactions.projectId} order by ${transactions.date} desc, ${transactions.id})`.mapWith(Number),
      })
      .from(transactions)
      .where(and(ofProject(id), not(transactions.isTransfer))),
    db
      .select({
        projectId: sql<string>`${plannedEntries.projectId}`,
        id: plannedEntries.id,
        name: plannedEntries.name,
        month: plannedEntries.month,
        amount: plannedEntries.amount,
      })
      .from(plannedEntries)
      .where(
        and(
          id === undefined ? isNotNull(plannedEntries.projectId) : eq(plannedEntries.projectId, id),
          isNull(plannedEntries.transactionId),
        ),
      )
      .orderBy(asc(plannedEntries.month)),
  ]);

  const summaries = summarizeProjects(
    monthly.map((r): ProjectMonthRow => ({ ...r, income: Number(r.income), expense: Number(r.expense) })),
  );
  return rows.map(({ matchType, pattern, direction, since, ...p }) => ({
    ...p,
    rule: matchType && pattern && since ? { matchType, pattern, direction, since } : null,
    summary: summaries.get(p.id) ?? emptySummary(),
    recent: recent
      .filter((t) => t.projectId === p.id && t.rank <= RECENT)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(({ id, date, amount, description }) => ({ id, date, amount, description })),
    planned: planned.filter((e) => e.projectId === p.id).map(({ id, name, month, amount }) => ({ id, name, month, amount })),
  }));
}

const ofProject = (id: string | undefined) =>
  id === undefined ? isNotNull(transactions.projectId) : eq(transactions.projectId, id);
