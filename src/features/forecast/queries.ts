import "server-only";
import { and, asc, eq, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, categories, plannedEntries, projectItems, projects, transactions } from "@/db/schema";
import { resolveBudget } from "@/features/budget/budget";
import { committedByCategory, isOpenInMonth } from "@/features/budget/progress";
import { listBudgetLines, listShareLines } from "@/features/budget/queries";
import { listCategoryNodes } from "@/features/categories/queries";
import { rollUp, rootResolver } from "@/features/categories/tree";
import { getCashBase } from "@/features/cash-flow/queries";
import { daysBetween } from "@/features/recurring/schedule";
import { listOpenDebts } from "@/features/debts/queries";
import { salaryExtraEntriesFor } from "@/features/salary-extras/queries";
import { listInstallmentPlans } from "@/features/installments/queries";
import { chargeEntries } from "@/features/recurring/charges";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { addDays, currentYearMonth, monthRange, shiftYearMonth, todayInSaoPaulo, type YearMonth } from "@/lib/dates";
import { cardShares, projectCash, remainingSpending, type CashMonth, type CashMonthInput } from "./cash";
import { estimate, forecastMonth, HISTORY_MONTHS, HISTORY_START, type ForecastCategory, type MonthForecast } from "./forecast";
import { ownAmount } from "@/features/debts/split-sql";

const UNCATEGORIZED_COLOR = "#a1a1aa";

export type PlannedEntry = { id: string; month: YearMonth; direction: "in" | "out"; name: string; amount: number };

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
  // Uncategorized money only counts from when transactions started being categorized.
  const history = (id: string | null) =>
    months.filter((m) => id !== null || m >= HISTORY_START).map((m) => byKey.get(`${id}|${m}`) ?? 0);
  return [
    ...all.map((c) => ({ ...c, history: history(c.id) })),
    { id: null, name: "Sem categoria", color: UNCATEGORIZED_COLOR, method: "avg3" as const, history: history(null) },
  ];
}

export const listPlannedEntries = cache(async (): Promise<PlannedEntry[]> =>
  db
    .select({
      id: plannedEntries.id,
      month: plannedEntries.month,
      direction: plannedEntries.direction,
      name: plannedEntries.name,
      amount: plannedEntries.amount,
    })
    .from(plannedEntries)
    .orderBy(asc(plannedEntries.month), asc(plannedEntries.createdAt)),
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
    listPlannedEntries(),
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

type ForecastBase = Awaited<ReturnType<typeof loadForecastBase>>;
type ExtraEntry = Awaited<ReturnType<typeof salaryExtraEntriesFor>>[number];

/**
 * One month's forecast. `since`: only what is still ahead from that day on counts among the
 * 13th/vacation entries and the debts (overdue ones too), for the current month.
 */
function buildMonth(base: ForecastBase, extras: readonly ExtraEntry[], month: YearMonth, since?: string): MonthForecast {
  const budget = resolveBudget(base.lines, base.shares, month);
  const inMonth = (date: string | null) => date !== null && date.slice(0, 7) === month;
  const projectEntries = (direction: "in" | "out") =>
    base.items
      .filter((i) => i.month === month && i.direction === direction)
      .map((i) => ({ name: `${i.project} · ${i.name}`, amount: i.amount, note: "projeto" }));
  const handPlanned = (direction: "in" | "out") =>
    base.planned.filter((p) => p.month === month && p.direction === direction).map(({ name, amount }) => ({ name, amount }));
  const due = (direction: "in" | "out") =>
    base.debts
      .filter((d) => d.direction === direction && (inMonth(d.dueDate) || (since !== undefined && d.dueDate !== null && d.dueDate < since)))
      .map(({ name, remaining }) => ({ name, amount: remaining }));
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
        .filter((e) => inMonth(e.date) && (since === undefined || e.date >= since))
        .map(({ name, amount, status }) => ({ name, amount, note: status === "estimated" ? "13º e férias · estimado" : "13º e férias" })),
      ...handPlanned("in"),
      ...projectEntries("in"),
    ],
    receivable: due("in"),
    payable: due("out"),
    plannedExpense: [...handPlanned("out"), ...projectEntries("out")],
  });
}

/** 13th and vacation entries of the months' years: derived from each year's configuration and the salary. */
function extrasFor(base: ForecastBase, months: readonly YearMonth[]) {
  return salaryExtraEntriesFor([...new Set(months.map((m) => Number(m.slice(0, 4))))], salaryEstimate(base.history));
}

/** `count` months of forecast from `from` on (future months; nothing realized is counted). Deduped per request. */
export const getForecasts = cache(async (from: YearMonth, count: number): Promise<MonthForecast[]> => {
  const base = await loadForecastBase();
  const months = Array.from({ length: count }, (_, i) => shiftYearMonth(from, i));
  const extras = await extrasFor(base, months);
  return months.map((month) => buildMonth(base, extras, month));
});

/** Not recurring, not an installment: the spending a cap or an estimate is about. */
const isVariable = and(
  eq(transactions.isTransfer, false),
  isNull(transactions.recurringExpenseId),
  or(isNull(transactions.installmentTotal), lte(transactions.installmentTotal, 1)),
);

/** This month's variable spending so far by top-level category (positive cents; refunds take it down). */
async function spentThisMonth(rootOf: ForecastBase["rootOf"]) {
  const { start, end } = monthRange(currentYearMonth());
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      net: sql<string>`coalesce(sum(${ownAmount}), 0)`,
      outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
    })
    .from(transactions)
    .where(and(gte(transactions.date, start), lt(transactions.date, end), isVariable))
    .groupBy(transactions.categoryId);
  const spent = new Map<string | null, number>();
  for (const r of rows) {
    const root = rootOf(r.categoryId);
    spent.set(root, (spent.get(root) ?? 0) - (r.categoryId === null ? Number(r.outflow) : Number(r.net)));
  }
  return spent;
}

/** Months behind each card's share of the variable spending. */
const SHARE_MONTHS = 3;

/** Variable outflows of the last complete months by account (positive cents). */
async function variableByAccount() {
  const current = currentYearMonth();
  const rows = await db
    .select({
      accountId: transactions.accountId,
      type: accounts.type,
      outflow: sql<string>`coalesce(-sum(${ownAmount}), 0)`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        gte(transactions.date, monthRange(shiftYearMonth(current, -SHARE_MONTHS)).start),
        lt(transactions.date, monthRange(current).start),
        lt(transactions.amount, 0),
        isVariable,
      ),
    )
    .groupBy(transactions.accountId, accounts.type);
  return rows.map((r) => ({ accountId: r.accountId, credit: r.type === "credit", outflow: Number(r.outflow) }));
}

export type CashForecast = {
  /** The current month from today on: where the next months start from. */
  current: CashMonth;
  /** From the next month on. */
  months: CashMonth[];
};

/**
 * The checking balance month by month on a cash basis, from today's balance: the rest of the
 * current month, then `count` future months. For the rest of the month only dated income counts
 * (13th/vacation, recurring, debts, planned: the history can't tell whether the salary is still
 * to come), and spending goes on at each category's daily pace. Null without bank balances. Deduped per request.
 */
export const getCashForecast = cache(async (count: number): Promise<CashForecast | null> => {
  const current = currentYearMonth();
  const today = todayInSaoPaulo();
  const months = Array.from({ length: count + 1 }, (_, i) => shiftYearMonth(current, i));
  const until = addDays(monthRange(months.at(-1)!).end, -1);
  const base = await loadForecastBase();
  const [extras, cash, spent, byAccount] = await Promise.all([
    extrasFor(base, months),
    getCashBase(until),
    spentThisMonth(base.rootOf),
    variableByAccount(),
  ]);
  if (!cash.hasBalance) return null;

  const total = (items: readonly { amount: number }[]) => items.reduce((sum, i) => sum + i.amount, 0);
  const { start, end } = monthRange(current);
  const daysInMonth = daysBetween(start, end);
  const daysLeft = daysBetween(today, end) - 1;
  const inputs: CashMonthInput[] = months.map((month, i) => {
    const f = buildMonth(base, extras, month, i === 0 ? today : undefined);
    if (i > 0) return { month, income: f.income.total, variable: total(f.expense.categories), plannedOut: total(f.expense.planned) };
    return {
      month,
      income: total(f.income.recurring) + total(f.income.planned) + total(f.income.receivable),
      variable: remainingSpending(f.expense.categories, spent, daysLeft / daysInMonth),
      plannedOut: total(f.expense.planned),
    };
  });
  const shares = cardShares(byAccount);
  const [first, ...rest] = projectCash({
    today,
    startBalance: cash.startBalance,
    months: inputs,
    cards: cash.cards.map((c) => ({ ...c, share: shares.get(c.id) ?? 0 })),
    committed: cash.committed,
  });
  return { current: first!, months: rest };
});

/** Monthly salary to base the 13th and vacation on: the estimates of the categories projected by their median. */
function salaryEstimate(history: ForecastBase["history"]): number {
  return history.filter((c) => c.method === "median6").reduce((total, c) => total + Math.max(estimate(c.method, c.history), 0), 0);
}

/** The monthly salary the 13th and vacation are estimated from, when none is typed. */
export async function salaryReference(): Promise<number> {
  return salaryEstimate((await loadForecastBase()).history);
}
