import "server-only";
import { and, asc, count, desc, eq, isNotNull, isNull, not, sql } from "drizzle-orm";
import { cache } from "react";
import type { Direction } from "@/features/recurring/schedule";
import type { MatchType } from "@/features/rules/engine";
import type { IsoDate, YearMonth } from "@/lib/dates";
import { db } from "@/db";
import { projectItems, projects, reserves, transactions } from "@/db/schema";
import { emptySummary, summarizeProjects, type ProjectMonthRow, type ProjectSummary } from "./summary";
import { ownAmount } from "@/features/debts/split-sql";
import { listReserves } from "@/features/reserves/queries";

export type ProjectOption = { id: string; name: string; color: string };

/** The Inbox rule, when set. */
export type ProjectRuleView = { matchType: MatchType; pattern: string; direction: Direction | null; since: IsoDate };

export type ProjectItem = {
  id: string;
  name: string;
  /** A cost ("out") or an income ("in"). */
  direction: Direction;
  /** The estimate (positive cents). */
  amount: number;
  month: YearMonth | null;
  /** The transaction that paid it, when linked. */
  paid: { id: string; date: IsoDate; amount: number; description: string } | null;
};

/** A project's transaction, to link an item to. */
export type ProjectTransaction = { id: string; date: IsoDate; amount: number; description: string };

export type ProjectListItem = ProjectOption & {
  /** Set by "Concluir": out of the pickers, the forecast and the Inbox. */
  completedOn: IsoDate | null;
  rule: ProjectRuleView | null;
  summary: ProjectSummary;
  /** The reserve saving for it, managed in Reservas. */
  reserve: (ProjectOption & { archived: boolean; balance: number }) | null;
  items: ProjectItem[];
  /** Its transactions (my part of splits), newest first, for linking items. */
  transactions: ProjectTransaction[];
};

/** Items of every project with what paid them. */
export const listProjectItems = cache(async () =>
  db
    .select({
      id: projectItems.id,
      projectId: projectItems.projectId,
      name: projectItems.name,
      direction: projectItems.direction,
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
    .where(isNull(projects.completedOn))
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
        completedOn: projects.completedOn,
        matchType: projects.matchType,
        pattern: projects.pattern,
        direction: projects.matchDirection,
        since: projects.matchSince,
        reserveId: reserves.id,
      })
      .from(projects)
      .leftJoin(reserves, eq(reserves.projectId, projects.id))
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
      .where(and(isNotNull(transactions.projectId), not(transactions.isTransfer)))
      .groupBy(transactions.projectId, month),
  ]);
  const [items, txs, reserveList] = await Promise.all([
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
      .where(and(isNotNull(transactions.projectId), not(transactions.isTransfer)))
      .orderBy(desc(transactions.date)),
    listReserves(),
  ]);
  const reserveById = new Map(reserveList.map((r) => [r.id, r]));

  const summaries = summarizeProjects(
    monthly.map((r): ProjectMonthRow => ({ ...r, income: Number(r.income), expense: Number(r.expense) })),
  );
  return rows.map(({ matchType, pattern, direction, since, reserveId, ...p }) => {
    const summary = summaries.get(p.id) ?? emptySummary();
    const reserve = reserveId ? reserveById.get(reserveId) : undefined;
    return {
      ...p,
      rule: matchType && pattern && since ? { matchType, pattern, direction, since } : null,
      summary,
      reserve: reserve
        ? { id: reserve.id, name: reserve.name, color: reserve.color, archived: reserve.archived, balance: reserve.balance }
        : null,
      items: items
        .filter((i) => i.projectId === p.id)
        .map(({ id, name, direction, amount, month, transactionId, date, paidAmount, description }) => ({
          id,
          name,
          direction,
          amount,
          month,
          paid:
            transactionId && date && paidAmount !== null && description !== null
              ? { id: transactionId, date, amount: Math.abs(paidAmount), description }
              : null,
        })),
      transactions: txs
        .filter((t) => t.projectId === p.id)
        .map(({ id, date, amount, description }) => ({ id, date, amount, description })),
    };
  });
}

export type PlannedProjectIncome = { id: string; project: ProjectOption; name: string; amount: number; month: YearMonth | null };

/** Income items of active projects not received yet (read-only in A receber: no debt is created). */
export async function listPlannedProjectIncome(): Promise<PlannedProjectIncome[]> {
  const rows = await db
    .select({
      id: projectItems.id,
      name: projectItems.name,
      amount: projectItems.amount,
      month: projectItems.month,
      projectId: projects.id,
      projectName: projects.name,
      projectColor: projects.color,
    })
    .from(projectItems)
    .innerJoin(projects, eq(projects.id, projectItems.projectId))
    .where(and(eq(projectItems.direction, "in"), isNull(projectItems.transactionId), isNull(projects.completedOn)))
    .orderBy(sql`${projectItems.month} nulls last`, asc(projects.name), asc(projectItems.name));
  return rows.map(({ projectId, projectName, projectColor, ...r }) => ({
    ...r,
    project: { id: projectId, name: projectName, color: projectColor },
  }));
}
