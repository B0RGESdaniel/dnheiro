import "server-only";
import { and, asc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { categories, categoryGoals, transactions } from "@/db/schema";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { currentYearMonth, monthRange, type YearMonth } from "@/lib/dates";
import { committedByCategory, goalProgress, type CommittedParts, type GoalKind, type GoalProgress } from "./progress";

export type MonthGoal = {
  id: string;
  categoryId: string;
  name: string;
  color: string;
  kind: GoalKind;
  amount: number;
  progress: GoalProgress;
  /** Current month only: what the committed amount is made of. */
  committedParts: CommittedParts | null;
};

/** Each category's net in the month (inflow + outflow), transfers excluded, as on the month page. */
async function categoryNets(month: YearMonth): Promise<Map<string, number>> {
  const { start, end } = monthRange(month);
  const rows = await db
    .select({ categoryId: transactions.categoryId, net: sql<string>`sum(${transactions.amount})` })
    .from(transactions)
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        isNotNull(transactions.categoryId),
      ),
    )
    .groupBy(transactions.categoryId);
  // sum() over integers arrives as a string.
  return new Map(rows.flatMap((r) => (r.categoryId ? [[r.categoryId, Number(r.net)]] : [])));
}

/** Installments and fixed expenses still to fall this month, by category. */
async function committedThisMonth(month: YearMonth): Promise<Map<string, CommittedParts>> {
  const [installments, recurring, skipped] = await Promise.all([
    listInstallmentPlans(),
    listRecurringExpenses(),
    listRecurringSkips(),
  ]);
  return committedByCategory({
    month,
    installments,
    recurring: recurring.map((r) => ({
      ...r,
      settledPeriods: new Set([...r.occurrences.map((o) => o.period), ...(skipped.get(r.id) ?? [])]),
    })),
  });
}

/** Every monthly goal against the month; committed amounts count only in the current month. Deduped per request. */
export const listMonthGoals = cache(async (month: YearMonth): Promise<MonthGoal[]> => {
  const isCurrent = month === currentYearMonth();
  const [goals, nets, committed] = await Promise.all([
    db
      .select({
        id: categoryGoals.id,
        categoryId: categoryGoals.categoryId,
        kind: categoryGoals.kind,
        amount: categoryGoals.amount,
        name: categories.name,
        color: categories.color,
      })
      .from(categoryGoals)
      .innerJoin(categories, eq(categories.id, categoryGoals.categoryId))
      .orderBy(asc(categoryGoals.kind), asc(categories.name)),
    categoryNets(month),
    isCurrent ? committedThisMonth(month) : Promise.resolve(new Map<string, CommittedParts>()),
  ]);
  return goals.map((g) => {
    const parts = committed.get(g.categoryId) ?? null;
    const committedAmount = g.kind === "cap" && parts ? parts.installments + parts.fixed : 0;
    return {
      ...g,
      progress: goalProgress(g, nets.get(g.categoryId) ?? 0, committedAmount),
      committedParts: isCurrent && g.kind === "cap" ? (parts ?? { installments: 0, fixed: 0 }) : null,
    };
  });
});
