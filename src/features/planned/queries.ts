import "server-only";
import { and, asc, desc, eq, gte, isNull, lt, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, categories, plannedEntries, projects, transactions } from "@/db/schema";
import { currentYearMonth, monthRange, type IsoDate, type YearMonth } from "@/lib/dates";

type Tag = { id: string; name: string; color: string };

/** A planned expense not linked to its transaction yet. */
export type PlannedInMonth = {
  id: string;
  month: YearMonth;
  date: IsoDate | null;
  name: string;
  /** Positive cents. */
  amount: number;
  category: Tag | null;
  project: Tag | null;
};

/** Planned expenses not linked to a transaction yet, in [from, to] (months). */
export async function openPlanned(from: YearMonth, to: YearMonth): Promise<PlannedInMonth[]> {
  const rows = await db
    .select({
      id: plannedEntries.id,
      month: plannedEntries.month,
      date: plannedEntries.date,
      name: plannedEntries.name,
      amount: plannedEntries.amount,
      categoryId: categories.id,
      categoryName: categories.name,
      categoryColor: categories.color,
      projectId: projects.id,
      projectName: projects.name,
      projectColor: projects.color,
    })
    .from(plannedEntries)
    .leftJoin(categories, eq(categories.id, plannedEntries.categoryId))
    .leftJoin(projects, eq(projects.id, plannedEntries.projectId))
    .where(
      and(
        gte(plannedEntries.month, from),
        lte(plannedEntries.month, to),
        isNull(plannedEntries.transactionId),
      ),
    )
    .orderBy(asc(plannedEntries.month), sql`${plannedEntries.date} nulls last`, asc(plannedEntries.createdAt));
  return rows.map(({ categoryId, categoryName, categoryColor, projectId, projectName, projectColor, ...r }) => ({
    ...r,
    category: categoryId && categoryName && categoryColor ? { id: categoryId, name: categoryName, color: categoryColor } : null,
    project: projectId && projectName && projectColor ? { id: projectId, name: projectName, color: projectColor } : null,
  }));
}

/** Planned expenses with a date in [from, to], not linked yet. */
export async function datedPlanned(from: IsoDate, to: IsoDate): Promise<PlannedInMonth[]> {
  const rows = await openPlanned(from.slice(0, 7), to.slice(0, 7));
  return rows.filter((p) => p.date !== null && p.date >= from && p.date <= to);
}

export type LinkCandidate = { id: string; date: IsoDate; description: string; amount: number; account: string };

/**
 * For each planned expense of the current month or earlier: outflows of its month not linked to
 * another one, from half to one and a half times its amount, closest first.
 */
export async function linkCandidates(entries: readonly PlannedInMonth[]): Promise<Map<string, LinkCandidate[]>> {
  const current = currentYearMonth();
  const due = entries.filter((e) => e.month <= current);
  const lists = await Promise.all(
    due.map(async (e) => {
      const { start, end } = monthRange(e.month);
      const rows = await db
        .select({
          id: transactions.id,
          date: transactions.date,
          description: transactions.description,
          amount: transactions.amount,
          account: accounts.name,
        })
        .from(transactions)
        .innerJoin(accounts, eq(accounts.id, transactions.accountId))
        .where(
          and(
            gte(transactions.date, start),
            lt(transactions.date, end),
            eq(transactions.isTransfer, false),
            lte(transactions.amount, -Math.round(e.amount / 2)),
            gte(transactions.amount, -Math.round(e.amount * 1.5)),
            sql`not exists (select 1 from ${plannedEntries} where ${plannedEntries.transactionId} = ${transactions.id})`,
          ),
        )
        .orderBy(sql`abs(${transactions.amount} + ${e.amount})`, desc(transactions.date))
        .limit(5);
      return [e.id, rows.map((r) => ({ ...r, amount: -r.amount }))] as const;
    }),
  );
  return new Map(lists);
}
