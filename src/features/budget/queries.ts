import "server-only";
import { and, eq, gt, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { budgetLines, budgetShares, categories, recurringExpenses, transactions } from "@/db/schema";
import { labeledTree, rootResolver, sumInScope } from "@/features/categories/tree";
import { listInstallmentPlans } from "@/features/installments/queries";
import { chargeEntries } from "@/features/recurring/charges";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { listReserves } from "@/features/reserves/queries";
import { currentYearMonth, monthRange, shiftYearMonth, type YearMonth } from "@/lib/dates";
import {
  budgetPlan,
  lowerCapSuggestion,
  median,
  realityModel,
  resolveBudget,
  spendingGroupResolver,
  type BudgetLine,
  type BudgetModel,
  type BudgetPlan,
  type BudgetValue,
  type ShareLine,
  type SpendingGroup,
} from "./budget";
import { actualByGroup, type GroupActual } from "./actual";
import { capProgress, committedByCategory, openRecurringByKind, type CapProgress } from "./progress";
import { ownAmount } from "@/features/debts/split-sql";

/** Months of history behind the income reference. */
const INCOME_MONTHS = 6;
/** Months of history behind variable spending averages and the real split. */
const AVERAGE_MONTHS = 3;

export const listBudgetLines = cache(async (): Promise<BudgetLine[]> =>
  db
    .select({
      id: budgetLines.id,
      month: budgetLines.month,
      kind: budgetLines.kind,
      categoryId: budgetLines.categoryId,
      reserveId: budgetLines.reserveId,
      amount: budgetLines.amount,
    })
    .from(budgetLines),
);

export const listShareLines = cache(async (): Promise<ShareLine[]> =>
  db
    .select({ id: budgetShares.id, month: budgetShares.month, group: budgetShares.group, shareBp: budgetShares.shareBp })
    .from(budgetShares),
);

/** [start, end) of the last `months` complete months. */
function recentMonths(months: number): { start: string; end: string } {
  const current = currentYearMonth();
  return { start: monthRange(shiftYearMonth(current, -months)).start, end: monthRange(current).start };
}

/** Each category's day-to-day net in the month (inflow + outflow): transfers and recurring items left out. */
async function categoryNets(month: YearMonth): Promise<Map<string, number>> {
  const { start, end } = monthRange(month);
  const rows = await db
    .select({ categoryId: transactions.categoryId, net: sql<string>`sum(${ownAmount})` })
    .from(transactions)
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        isNull(transactions.recurringExpenseId),
        isNotNull(transactions.categoryId),
      ),
    )
    .groupBy(transactions.categoryId);
  // sum() over integers arrives as a string.
  return new Map(rows.flatMap((r) => (r.categoryId ? [[r.categoryId, Number(r.net)]] : [])));
}

/** Recurring items expected in the month, by kind, and installments still to fall, by category (none for past months). */
async function stillCommitted(month: YearMonth): Promise<{ recurring: Map<string, number>; installments: Map<string | null, number> }> {
  if (month < currentYearMonth()) return { recurring: new Map(), installments: new Map() };
  const [plans, recurring, skipped] = await Promise.all([listInstallmentPlans(), listRecurringExpenses(), listRecurringSkips()]);
  const entries = recurring.flatMap((r) => chargeEntries(r, skipped.get(r.id)));
  const installments = new Map<string | null, number>();
  for (const [id, parts] of committedByCategory({ month, installments: plans, recurring: [] })) installments.set(id, parts.installments);
  return { recurring: openRecurringByKind(month, entries), installments };
}

/** Recurring outflows posted in [start, end), by recurring kind (positive cents). */
async function postedRecurring(start: string, end: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ kind: recurringExpenses.kind, total: sql<string>`coalesce(-sum(${ownAmount}), 0)` })
    .from(transactions)
    .innerJoin(recurringExpenses, eq(recurringExpenses.id, transactions.recurringExpenseId))
    .where(and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.isTransfer, false), lt(transactions.amount, 0)))
    .groupBy(recurringExpenses.kind);
  return new Map(rows.map((r) => [r.kind, Number(r.total)]));
}

/** Installments posted in [start, end) that aren't recurring occurrences, by category (positive cents). */
async function postedInstallments(start: string, end: string): Promise<Map<string | null, number>> {
  const rows = await db
    .select({ categoryId: transactions.categoryId, total: sql<string>`coalesce(-sum(${ownAmount}), 0)` })
    .from(transactions)
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        lt(transactions.amount, 0),
        isNull(transactions.recurringExpenseId),
        gt(transactions.installmentTotal, 1),
      ),
    )
    .groupBy(transactions.categoryId);
  return new Map(rows.map((r) => [r.categoryId, Number(r.total)]));
}

function addMaps<K>(...maps: ReadonlyMap<K, number>[]): Map<K, number> {
  const total = new Map<K, number>();
  for (const map of maps) for (const [key, value] of map) total.set(key, (total.get(key) ?? 0) + value);
  return total;
}

/**
 * Average monthly day-to-day spending of the last complete months, by category: recurring items
 * and installments left out. Categorized money goes by its net (a refund lowers it); uncategorized
 * money by its outflows only, since its inflows mean nothing in particular.
 */
async function variableAverages(): Promise<Map<string | null, number>> {
  const { start, end } = recentMonths(AVERAGE_MONTHS);
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      net: sql<string>`sum(${ownAmount})`,
      outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
    })
    .from(transactions)
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        isNull(transactions.recurringExpenseId),
        or(isNull(transactions.installmentTotal), lte(transactions.installmentTotal, 1)),
      ),
    )
    .groupBy(transactions.categoryId);
  const averages = new Map<string | null, number>();
  for (const r of rows) {
    const spent = r.categoryId === null ? -Number(r.outflow) : Math.max(0, -Number(r.net));
    if (spent > 0) averages.set(r.categoryId, Math.round(spent / AVERAGE_MONTHS));
  }
  return averages;
}

/** Money that came in per month (transfers excluded) over [start, end). */
async function monthlyIncome(start: string, end: string): Promise<number[]> {
  const rows = await db
    .select({ total: sql<string>`sum(${ownAmount})` })
    .from(transactions)
    .where(and(gte(transactions.date, start), lt(transactions.date, end), gt(transactions.amount, 0), eq(transactions.isTransfer, false)))
    .groupBy(sql`date_trunc('month', ${transactions.date})`);
  return rows.map((r) => Number(r.total));
}

/** How the income actually split over the last complete months. */
async function reality(variable: Map<string | null, number>, groupOf: (id: string | null) => SpendingGroup): Promise<BudgetModel> {
  const { start, end } = recentMonths(AVERAGE_MONTHS);
  const [incomes, recurring, installments] = await Promise.all([
    monthlyIncome(start, end),
    postedRecurring(start, end),
    postedInstallments(start, end),
  ]);
  const spending: Record<SpendingGroup, number> = { essential: 0, lifestyle: 0 };
  for (const [id, average] of variable) spending[groupOf(id)] += average * AVERAGE_MONTHS;
  for (const [id, total] of installments) spending[groupOf(id)] += total;
  return realityModel({
    income: incomes.reduce((a, b) => a + b, 0),
    fixed: [...recurring.values()].reduce((a, b) => a + b, 0),
    ...spending,
  });
}

export type BudgetCap = {
  categoryId: string;
  /** Set for a subcategory's cap, which is a piece of its parent's (when the parent has one). */
  parentId: string | null;
  /** "Transporte › Uber/99" for a subcategory. */
  name: string;
  /** Just "Uber/99", for when it's shown under its parent. */
  ownName: string;
  color: string;
  group: SpendingGroup;
  value: BudgetValue;
  /** Installments of the month in the category (posted + still to fall): inside the cap. */
  installments: number;
  /** Recent monthly average of the category's day-to-day spending. */
  average: number;
  /** Against the day-to-day spending so far plus the installments still to fall. */
  progress: CapProgress;
  /** Top-level caps: the sum of their subcategories' caps (over `value` is worth a warning). */
  childCaps: number;
  /** Estilo de vida only: a lower cap to aim for (average − 15%), when it's under the current cap. */
  suggestion: number | null;
};

export type UncappedCategory = { id: string; name: string; color: string; group: SpendingGroup; average: number; installments: number };

export type BudgetMonth = {
  month: YearMonth;
  income: BudgetValue | null;
  shares: Map<string, BudgetValue>;
  caps: BudgetCap[];
  plan: BudgetPlan;
  /** Median income of the last complete months, as a reference for the expected income. */
  incomeReference: number | null;
  /** The real split of recent months, as a model to start from. */
  reality: BudgetModel;
  /** Spending categories without a cap in force this month, with their average, to add one. */
  uncapped: UncappedCategory[];
  /** Non-recurring net of each category in the month (signed cents; uncategorized left out). */
  nets: Map<string, number>;
  /** What the month really took of Fixos and the spending groups. */
  actual: GroupActual;
};

/** The budget in force in the month, with each cap's progress and the month's plan. Deduped per request. */
export const getBudgetMonth = cache(async (month: YearMonth): Promise<BudgetMonth> => {
  const { start, end } = monthRange(month);
  const recent = recentMonths(INCOME_MONTHS);
  const [lines, shares, categoryRows, nets, still, recurringPosted, installmentsPosted, averages, incomes, reserveList] = await Promise.all([
    listBudgetLines(),
    listShareLines(),
    db
      .select({
        id: categories.id,
        name: categories.name,
        color: categories.color,
        parentId: categories.parentId,
        budgetPriority: categories.budgetPriority,
      })
      .from(categories),
    categoryNets(month),
    stillCommitted(month),
    postedRecurring(start, end),
    postedInstallments(start, end),
    variableAverages(),
    monthlyIncome(recent.start, recent.end),
    listReserves(),
  ]);
  // Tree order, subcategories labeled "Transporte › Uber/99" and placed under their parent.
  const allCategories = labeledTree(categoryRows);
  const ownName = new Map(categoryRows.map((c) => [c.id, c.name]));
  const rootOf = rootResolver(categoryRows);
  const groupOf = spendingGroupResolver(categoryRows);
  const budget = resolveBudget(lines, shares, month);
  const installments = addMaps(installmentsPosted, still.installments);
  const plan = budgetPlan({
    budget,
    fixedByKind: addMaps(recurringPosted, still.recurring),
    installments,
    variableAverage: averages,
    rootOf,
    groupOf,
    reserves: reserveList
      .filter((r) => !r.archived)
      .map((r) => ({ id: r.id, name: r.name, suggested: r.pace.perMonthWithYield })),
  });
  const planned = new Map(plan.caps.map((c) => [c.categoryId, c]));

  // A top-level category's cap measures the whole family; a subcategory's, only itself.
  const scoped = <T>(map: ReadonlyMap<string | null, T>, id: string, valueOf: (value: T) => number) =>
    sumInScope(map, id, rootOf, valueOf);
  const sumOf = (map: ReadonlyMap<string | null, number>, id: string) => scoped(map, id, (v) => v);

  const caps = allCategories.flatMap((category): BudgetCap[] => {
    const value = budget.caps.get(category.id);
    if (!value) return [];
    const group = groupOf(category.id);
    const average = sumOf(averages, category.id);
    const lower = group === "lifestyle" ? lowerCapSuggestion(average) : null;
    return [
      {
        categoryId: category.id,
        parentId: category.parentId,
        name: category.name,
        ownName: ownName.get(category.id) ?? category.name,
        color: category.color,
        group,
        value,
        installments: sumOf(installments, category.id),
        average,
        progress: capProgress(value.amount, scoped(nets, category.id, (n) => n), sumOf(still.installments, category.id)),
        childCaps: planned.get(category.id)?.childCaps ?? 0,
        suggestion: lower !== null && lower < value.amount ? lower : null,
      },
    ];
  });

  return {
    month,
    income: budget.income,
    shares: budget.shares,
    caps,
    plan,
    incomeReference: median(incomes),
    reality: await reality(averages, groupOf),
    uncapped: allCategories
      .filter((c) => !budget.caps.has(c.id))
      .map(({ id, name, color }) => ({
        id,
        name,
        color,
        group: groupOf(id),
        average: sumOf(averages, id),
        installments: sumOf(installments, id),
      })),
    nets,
    actual: actualByGroup({ fixedPosted: [...recurringPosted.values()].reduce((a, b) => a + b, 0), nets, groupOf }),
  };
});
