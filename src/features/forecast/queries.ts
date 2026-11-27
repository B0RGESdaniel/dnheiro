import "server-only";
import { and, asc, eq, gte, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { categories, plannedIncomes, projectItems, projects, transactions } from "@/db/schema";
import { resolveBudget } from "@/features/budget/budget";
import { committedByCategory, isOpenInMonth } from "@/features/budget/progress";
import { listBudgetLines, listShareLines } from "@/features/budget/queries";
import { listCategoryNodes } from "@/features/categories/queries";
import { rollUp, rootResolver } from "@/features/categories/tree";
import { listOpenDebts } from "@/features/debts/queries";
import { salaryExtraEntriesFor } from "@/features/salary-extras/queries";
import { listInstallmentPlans } from "@/features/installments/queries";
import { chargeEntries } from "@/features/recurring/charges";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { currentYearMonth, monthRange, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { estimate, forecastMonth, HISTORY_MONTHS, type ForecastCategory, type MonthForecast } from "./forecast";
import { ownAmount } from "@/features/debts/split-sql";

const UNCATEGORIZED_COLOR = "#a1a1aa";

export type PlannedIncome = { id: string; month: YearMonth; name: string; amount: number };

/**
 * Monthly nets of the last complete months by top-level category, subcategories included
 * (transfers out); uncategorized money by its outflows only.
 */
async function categoryHistory(): Promise<ForecastCategory[]> {
  const current = currentYearMonth();
  const months = Array.from({ length: HISTORY_MONTHS }, (_, i) => shiftYearMonth(current, i - HISTORY_MONTHS));
  const [all, nodes, rows] = await Promise.all([
    db
      .select({ id: categories.id, name: categories.name, color: categories.color, method: categories.projection })
      .from(categories)
      .where(isNull(categories.parentId))
      .orderBy(asc(categories.name)),
    listCategoryNodes(),
    db
      .select({
        categoryId: transactions.categoryId,
        month: sql<string>`to_char(${transactions.date}, 'YYYY-MM')`,
        net: sql<string>`sum(${ownAmount})`,
        outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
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
  const rootOf = rootResolver(nodes);
  const byKey = new Map<string, number>();
  for (const r of rows) {
    const key = `${rootOf(r.categoryId)}|${r.month}`;
    byKey.set(key, (byKey.get(key) ?? 0) + (r.categoryId === null ? Number(r.outflow) : Number(r.net)));
  }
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

export type ScheduledProjectItem = { month: YearMonth; name: string; project: string; direction: "in" | "out"; amount: number };

/** Unpaid items of active projects that have a month: planned costs and income. */
export const listScheduledProjectItems = cache(async (): Promise<ScheduledProjectItem[]> => {
  const rows = await db
    .select({
      month: projectItems.month,
      name: projectItems.name,
      project: projects.name,
      direction: projectItems.direction,
      amount: projectItems.amount,
    })
    .from(projectItems)
    .innerJoin(projects, eq(projects.id, projectItems.projectId))
    .where(and(isNull(projectItems.transactionId), isNotNull(projectItems.month), isNull(projects.completedOn)))
    .orderBy(asc(projectItems.month), asc(projects.name));
  return rows.flatMap((r) => (r.month ? [{ ...r, month: r.month }] : []));
});

const loadForecastBase = cache(async () => {
  const [history, nodes, lines, shares, installments, recurring, skipped, planned, debts, items] = await Promise.all([
    categoryHistory(),
    listCategoryNodes(),
    listBudgetLines(),
    listShareLines(),
    listInstallmentPlans(),
    listRecurringExpenses(),
    listRecurringSkips(),
    listPlannedIncomes(),
    listOpenDebts(),
    listScheduledProjectItems(),
  ]);
  return {
    history,
    rootOf: rootResolver(nodes),
    lines,
    shares,
    installments,
    recurring: recurring.flatMap((r) => chargeEntries(r, skipped.get(r.id))),
    planned,
    debts,
    items,
  };
});

/**
 * Caps by top-level category: its own when set (it covers the family); otherwise the sum of its
 * subcategories' caps, as a floor under the history's estimate.
 */
function familyCaps(caps: ReadonlyMap<string, { amount: number }>, rootOf: (id: string | null) => string | null) {
  const own = new Map<string, number>();
  const children = new Map<string, number>();
  for (const [id, { amount }] of caps) {
    const root = rootOf(id);
    if (root === id) own.set(id, amount);
    else if (root) children.set(root, (children.get(root) ?? 0) + amount);
  }
  for (const id of own.keys()) children.delete(id);
  return { caps: own, childCaps: children };
}

/** `count` months of forecast from `from` on (future months; nothing realized is counted). Deduped per request. */
export const getForecasts = cache(async (from: YearMonth, count: number): Promise<MonthForecast[]> => {
  const base = await loadForecastBase();
  const months = Array.from({ length: count }, (_, i) => shiftYearMonth(from, i));
  // 13th and vacation: derived from each year's configuration and the salary.
  const extras = await salaryExtraEntriesFor([...new Set(months.map((m) => Number(m.slice(0, 4))))], salaryEstimate(base.history));
  return months.map((month) => {
    const budget = resolveBudget(base.lines, base.shares, month);
    const inMonth = (date: string | null) => date !== null && date.slice(0, 7) === month;
    const projectEntries = (direction: "in" | "out") =>
      base.items
        .filter((i) => i.month === month && i.direction === direction)
        .map((i) => ({ name: `${i.project} · ${i.name}`, amount: i.amount }));
    const due = (direction: "in" | "out") =>
      base.debts.filter((d) => d.direction === direction && inMonth(d.dueDate)).map(({ name, remaining }) => ({ name, amount: remaining }));
    return forecastMonth({
      month,
      categories: base.history,
      ...familyCaps(budget.caps, base.rootOf),
      committed: rollUp(
        committedByCategory({ month, installments: base.installments, recurring: base.recurring }),
        base.rootOf,
        (a, b) => ({ installments: a.installments + b.installments, fixed: a.fixed + b.fixed }),
      ),
      recurringIncome: base.recurring
        .filter((r) => r.direction === "in" && isOpenInMonth(r, month))
        .map((r) => ({ name: r.name, amount: r.expectedAmount, categoryId: base.rootOf(r.categoryId) })),
      planned: [
        ...extras
          .filter((e) => e.date.slice(0, 7) === month)
          .map(({ name, amount, status }) => ({ name, amount, note: status === "estimated" ? "13º e férias · estimado" : "13º e férias" })),
        ...base.planned.filter((p) => p.month === month).map(({ name, amount }) => ({ name, amount })),
        ...projectEntries("in").map((item) => ({ ...item, note: "projeto" })),
      ],
      receivable: due("in"),
      payable: due("out"),
      plannedExpense: projectEntries("out"),
    });
  });
});

/** Monthly salary to base the 13th and vacation on: the estimates of the categories projected by their median. */
function salaryEstimate(history: Awaited<ReturnType<typeof loadForecastBase>>["history"]): number {
  return history.filter((c) => c.method === "median6").reduce((total, c) => total + Math.max(estimate(c.method, c.history), 0), 0);
}

/** The monthly salary the 13th and vacation are estimated from, when none is typed. */
export async function salaryReference(): Promise<number> {
  return salaryEstimate((await loadForecastBase()).history);
}
