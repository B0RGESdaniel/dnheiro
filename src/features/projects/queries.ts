import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, FINANCE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { and, asc, count, desc, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { MatchType } from "@/features/rules/engine";
import type { IsoDate } from "@/lib/dates";
import { db } from "@/db";
import { projects, transactions } from "@/db/schema";
import type { Direction } from "./suggest";
import { emptySummary, summarizeProjects, type ProjectMonthRow, type ProjectSummary } from "./summary";
import { ownAmount } from "@/features/splits/split-sql";

export type ProjectOption = { id: string; name: string; color: string };

/** Revisão rule, when set. */
export type ProjectRuleView = { matchType: MatchType; pattern: string; direction: Direction | null; since: IsoDate };

export type ProjectListItem = ProjectOption & {
  /** Set by "Concluir": out of the pickers and the suggestions. */
  completedOn: IsoDate | null;
  rule: ProjectRuleView | null;
  summary: ProjectSummary;
};

/** Active projects, for pickers and filters. */
export const listProjectOptions = cached(async (_key: CacheKey): Promise<ProjectOption[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({ id: projects.id, name: projects.name, color: projects.color })
    .from(projects)
    .where(isNull(projects.completedOn))
    .orderBy(asc(projects.name));
});

/** Every project with its totals; transfers don't count, as everywhere else. */
export const listProjects = cached(async (_key: CacheKey): Promise<ProjectListItem[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const month = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;
  const [rows, monthly] = await Promise.all([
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
      .where(and(isNotNull(transactions.projectId), ne(transactions.kind, "transfer")))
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
});
