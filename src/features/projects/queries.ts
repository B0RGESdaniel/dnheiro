import "server-only";
import { and, asc, count, desc, eq, isNotNull, not, sql } from "drizzle-orm";
import { cache } from "react";
import type { Direction } from "@/features/recurring/schedule";
import type { MatchType } from "@/features/rules/engine";
import type { IsoDate, YearMonth } from "@/lib/dates";
import { db } from "@/db";
import { projectItems, projects, reserves, transactions } from "@/db/schema";
import { emptySummary, summarizeProjects, type ProjectMonthRow, type ProjectSummary } from "./summary";
import { ownAmount } from "@/features/debts/split-sql";

export type ProjectOption = { id: string; name: string; color: string };

/** The Inbox rule, when set. */
export type ProjectRuleView = { matchType: MatchType; pattern: string; direction: Direction | null; since: IsoDate };

export type ProjectItem = {
  id: string;
  name: string;
  /** The estimate (positive cents). */
  amount: number;
  month: YearMonth | null;
  /** The transaction that paid it, when linked. */
  paid: { id: string; date: IsoDate; amount: number; description: string } | null;
};

/** A project's transaction, to link an item to. */
export type ProjectTransaction = { id: string; date: IsoDate; amount: number; description: string };

export type ProjectListItem = ProjectOption & {
  archived: boolean;
  rule: ProjectRuleView | null;
  summary: ProjectSummary;
  /** The reserve saving for it, managed in Reservas. */
  reserve: ProjectOption | null;
  items: ProjectItem[];
  /** Outflows, newest first, for linking items. */
  outflows: ProjectTransaction[];
};

/** Items of every project with what paid them. */
export const listProjectItems = cache(async () =>
  db
    .select({
      id: projectItems.id,
      projectId: projectItems.projectId,
      name: projectItems.name,
      amount: projectItems.amount,
      month: projectItems.month,
      transactionId: transactions.id,
      date: transactions.date,
      paidAmount: transactions.amount,
      description: transactions.description,
    })
    .from(projectItems)
    .leftJoin(transactions, eq(transactions.id, projectItems.transactionId))
    .orderBy(asc(projectItems.month), asc(projectItems.createdAt)),
);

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
        reserveId: reserves.id,
        reserveName: reserves.name,
        reserveColor: reserves.color,
      })
      .from(projects)
      .leftJoin(reserves, eq(reserves.projectId, projects.id))
      .orderBy(asc(projects.archived), asc(projects.name)),
    db
      .select({
        projectId: sql<string>`${transactions.projectId}`,
        month,
        income: sql<number>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} > 0), 0)::bigint`,
        expense: sql<number>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)::bigint`,
        count: count(),
      })
      .from(transactions)
      .where(and(isNotNull(transactions.projectId), not(transactions.isTransfer)))
      .groupBy(transactions.projectId, month),
  ]);
  const [items, outflows] = await Promise.all([
    listProjectItems(),
    db
      .select({
        projectId: sql<string>`${transactions.projectId}`,
        id: transactions.id,
        date: transactions.date,
        // My part of a split: the project counts what it cost me.
        amount: sql<number>`${ownAmount}`.mapWith(Number),
        description: transactions.description,
      })
      .from(transactions)
      .where(and(isNotNull(transactions.projectId), not(transactions.isTransfer), sql`${transactions.amount} < 0`))
      .orderBy(desc(transactions.date)),
  ]);

  const summaries = summarizeProjects(
    monthly.map((r): ProjectMonthRow => ({ ...r, income: Number(r.income), expense: Number(r.expense) })),
  );
  return rows.map(({ matchType, pattern, direction, since, reserveId, reserveName, reserveColor, ...p }) => {
    const summary = summaries.get(p.id) ?? emptySummary();
    return {
      ...p,
      rule: matchType && pattern && since ? { matchType, pattern, direction, since } : null,
      summary,
      reserve: reserveId && reserveName && reserveColor ? { id: reserveId, name: reserveName, color: reserveColor } : null,
      items: items
        .filter((i) => i.projectId === p.id)
        .map(({ id, name, amount, month, transactionId, date, paidAmount, description }) => ({
          id,
          name,
          amount,
          month,
          paid:
            transactionId && date && paidAmount !== null && description !== null
              ? { id: transactionId, date, amount: -paidAmount, description }
              : null,
        })),
      outflows: outflows
        .filter((t) => t.projectId === p.id)
        .map(({ id, date, amount, description }) => ({ id, date, amount, description })),
    };
  });
}
