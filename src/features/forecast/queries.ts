import "server-only";
import { and, asc, eq, gte, isNotNull, isNull, lt, not, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { categories, plannedIncomes, projectItems, projects, transactions } from "@/db/schema";
import { resolveBudget } from "@/features/budget/budget";
import { committedByCategory, isOpenInMonth } from "@/features/budget/progress";
import { listBudgetLines, listShareLines } from "@/features/budget/queries";
import { listOpenDebts } from "@/features/debts/queries";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { currentYearMonth, monthRange, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { estimate, forecastMonth, HISTORY_MONTHS, type ForecastCategory, type MonthForecast } from "./forecast";

const UNCATEGORIZED_COLOR = "#a1a1aa";

export type PlannedIncome = { id: string; month: YearMonth; name: string; amount: number };

/** Monthly nets of the last complete months by category (transfers out); uncategorized money by its outflows only. */
async function categoryHistory(): Promise<ForecastCategory[]> {
  const current = currentYearMonth();
  const months = Array.from({ length: HISTORY_MONTHS }, (_, i) => shiftYearMonth(current, i - HISTORY_MONTHS));
  const [all, rows] = await Promise.all([
    db
      .select({ id: categories.id, name: categories.name, color: categories.color, method: categories.projection })
      .from(categories)
      .orderBy(asc(categories.name)),
    db
      .select({
        categoryId: transactions.categoryId,
        month: sql<string>`to_char(${transactions.date}, 'YYYY-MM')`,
        net: sql<string>`sum(${transactions.amount})`,
        outflow: sql<string>`coalesce(sum(${transactions.amount}) filter (where ${transactions.amount} < 0), 0)`,
      })
      .from(transactions)
      .where(
        and(
          gte(transactions.date, monthRange(months[0]!).start),
          lt(transactions.date, monthRange(current).start),
          eq(transactions.isTransfer, false),
        ),
      )
      .groupBy(transactions.categoryId, sql`2`),
  ]);
  // sum() over integers arrives as a string.
  const byKey = new Map(rows.map((r) => [`${r.categoryId}|${r.month}`, r.categoryId === null ? Number(r.outflow) : Number(r.net)]));
  const history = (id: string | null) => months.map((m) => byKey.get(`${id}|${m}`) ?? 0);
  return [
    ...all.map((c) => ({ ...c, history: history(c.id) })),
    { id: null, name: "Sem categoria", color: UNCATEGORIZED_COLOR, method: "avg3" as const, history: history(null) },
  ];
}

export const listPlannedIncomes = cache(async (): Promise<PlannedIncome[]> =>
  db
    .select({ id: plannedIncomes.id, month: plannedIncomes.month, name: plannedIncomes.name, amount: plannedIncomes.amount })
    .from(plannedIncomes)
    .orderBy(asc(plannedIncomes.month), asc(plannedIncomes.createdAt)),
);

/** Unpaid items of active projects that have a month. */
async function scheduledItems(): Promise<{ month: YearMonth; name: string; amount: number }[]> {
  const rows = await db
    .select({ month: projectItems.month, item: projectItems.name, project: projects.name, amount: projectItems.amount })
    .from(projectItems)
    .innerJoin(projects, eq(projects.id, projectItems.projectId))
    .where(and(isNull(projectItems.transactionId), isNotNull(projectItems.month), not(projects.archived)));
  return rows.flatMap((r) => (r.month ? [{ month: r.month, name: `${r.project} · ${r.item}`, amount: r.amount }] : []));
}

const loadForecastBase = cache(async () => {
  const [history, lines, shares, installments, recurring, skipped, planned, debts, items] = await Promise.all([
    categoryHistory(),
    listBudgetLines(),
    listShareLines(),
    listInstallmentPlans(),
    listRecurringExpenses(),
    listRecurringSkips(),
    listPlannedIncomes(),
    listOpenDebts(),
    scheduledItems(),
  ]);
  return {
    history,
    lines,
    shares,
    installments,
    recurring: recurring.map((r) => ({
      ...r,
      settledPeriods: new Set([...r.occurrences.map((o) => o.period), ...(skipped.get(r.id) ?? [])]),
    })),
    planned,
    debts,
    items,
  };
});

/** `count` months of forecast from `from` on (future months; nothing realized is counted). Deduped per request. */
export const getForecasts = cache(async (from: YearMonth, count: number): Promise<MonthForecast[]> => {
  const base = await loadForecastBase();
  return Array.from({ length: count }, (_, i) => {
    const month = shiftYearMonth(from, i);
    const budget = resolveBudget(base.lines, base.shares, month);
    const inMonth = (date: string | null) => date !== null && date.slice(0, 7) === month;
    const due = (direction: "in" | "out") =>
      base.debts.filter((d) => d.direction === direction && inMonth(d.dueDate)).map(({ name, remaining }) => ({ name, amount: remaining }));
    return forecastMonth({
      month,
      categories: base.history,
      caps: new Map([...budget.caps].map(([id, value]) => [id, value.amount])),
      committed: committedByCategory({ month, installments: base.installments, recurring: base.recurring }),
      recurringIncome: base.recurring
        .filter((r) => r.direction === "in" && isOpenInMonth(r, month))
        .map((r) => ({ name: r.name, amount: r.expectedAmount, categoryId: r.categoryId })),
      planned: base.planned.filter((p) => p.month === month).map(({ name, amount }) => ({ name, amount })),
      receivable: due("in"),
      payable: due("out"),
      plannedExpense: base.items.filter((i) => i.month === month).map(({ name, amount }) => ({ name, amount })),
    });
  });
});

/** Monthly salary to base the 13th and vacation on: the estimates of the categories projected by their median. */
export async function salaryReference(): Promise<number> {
  const { history } = await loadForecastBase();
  return history.filter((c) => c.method === "median6").reduce((total, c) => total + Math.max(estimate(c.method, c.history), 0), 0);
}
