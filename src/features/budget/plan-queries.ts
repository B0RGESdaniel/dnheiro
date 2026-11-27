import "server-only";
import { and, asc, eq, gt, gte, isNotNull, isNull, lt, not, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { categories, investmentMovements, investments, plannedEntries, reserves, transactions } from "@/db/schema";
import { ownAmount } from "@/features/debts/split-sql";
import { fundBalances, fundContributions, fundMonthly, type FundMonthly } from "@/features/funds/funds";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { currentYearMonth, monthRange, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { resolveBudget, type BudgetValue } from "./budget";
import { capRows, monthPlan, recurringInMonth, splitNets, type CapRow, type MonthPlan, type RecurringInMonth } from "./plan";
import { listBudgetLines, variableAverages } from "./queries";

export type InstallmentInMonth = {
  key: string;
  description: string;
  categoryName: string | null;
  number: number;
  total: number;
  /** Positive cents. */
  amount: number;
  /** Already imported (else expected from the purchase's earlier installments). */
  posted: boolean;
};

export type PlannedInMonth = { id: string; month: YearMonth; direction: "in" | "out"; name: string; amount: number };

export type FundInMonth = {
  id: string;
  name: string;
  color: string;
  targetAmount: number | null;
  targetMonth: YearMonth | null;
  balance: number;
  /** Net deposits in the month (buys − sells), positive cents. */
  deposited: number;
  /** The typed amount in force, if any. */
  value: BudgetValue | null;
  monthly: FundMonthly;
};

export type PlanCap = CapRow & { value: BudgetValue | null };

export type PlanMonth = {
  month: YearMonth;
  /** Null for months other than the current one. */
  today: IsoDate | null;
  income: BudgetValue | null;
  received: number;
  plan: MonthPlan;
  recurring: RecurringInMonth[];
  installments: InstallmentInMonth[];
  planned: PlannedInMonth[];
  funds: FundInMonth[];
  /** Net deposits into all funds in the month. */
  saved: number;
  caps: PlanCap[];
  /** Categories without a cap in force, with their recent day-to-day average, to add one. */
  uncapped: { id: string; name: string; average: number; installments: number }[];
};

/**
 * Day-to-day money of the month by category (signed cents, my part): what Fixos and the funds
 * already cover is left out — transfers, recurring and installment outflows, expenses paid with
 * a fund's money and the transactions of a planned expense.
 */
async function dayToDayNets(month: YearMonth) {
  const { start, end } = monthRange(month);
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      net: sql<string>`coalesce(sum(${ownAmount}), 0)`,
      inflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} > 0), 0)`,
      outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
    })
    .from(transactions)
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        isNull(transactions.paidByFundId),
        or(gt(transactions.amount, 0), and(isNull(transactions.recurringExpenseId), or(isNull(transactions.installmentTotal), lt(transactions.installmentTotal, 2)))),
        sql`not exists (select 1 from ${plannedEntries} where ${plannedEntries.transactionId} = ${transactions.id})`,
      ),
    )
    .groupBy(transactions.categoryId);
  const nets = new Map<string, number>();
  let uncategorized = { inflow: 0, outflow: 0 };
  for (const r of rows) {
    if (r.categoryId) nets.set(r.categoryId, Number(r.net));
    else uncategorized = { inflow: Number(r.inflow), outflow: Number(r.outflow) };
  }
  return { nets, uncategorized };
}

/** Installments posted in the month (card purchases split in n), with their category. */
async function postedInstallments(month: YearMonth) {
  const { start, end } = monthRange(month);
  return db
    .select({
      id: transactions.id,
      description: transactions.description,
      categoryName: categories.name,
      number: transactions.installmentNumber,
      total: transactions.installmentTotal,
      amount: sql<number>`${ownAmount}`.mapWith(Number),
    })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .where(
      and(
        gte(transactions.date, start),
        lt(transactions.date, end),
        eq(transactions.isTransfer, false),
        lt(transactions.amount, 0),
        isNull(transactions.recurringExpenseId),
        isNull(transactions.paidByFundId),
        sql`${transactions.installmentTotal} > 1`,
      ),
    )
    .orderBy(asc(transactions.amount));
}

/** Funds with what is in them, and the holdings' buys and sells from `since` on. */
async function fundsWithMovements(since: IsoDate) {
  const [funds, holdings, movements] = await Promise.all([
    db
      .select({ id: reserves.id, name: reserves.name, color: reserves.color, targetAmount: reserves.targetAmount, targetMonth: reserves.targetMonth })
      .from(reserves)
      .where(not(reserves.archived))
      .orderBy(sql`${reserves.targetMonth} asc nulls last`, sql`${reserves.targetAmount} asc nulls last`, asc(reserves.name)),
    db.select({ externalId: investments.externalId, fundId: investments.fundId, balance: investments.balance }).from(investments).where(isNotNull(investments.fundId)),
    db
      .select({ investmentExternalId: investmentMovements.investmentExternalId, date: investmentMovements.date, type: investmentMovements.type, amount: investmentMovements.amount })
      .from(investmentMovements)
      .where(gte(investmentMovements.date, since)),
  ]);
  return { funds, holdings, movements };
}

/** The month's plan: income, Fixos item by item, each fund's amount, and the day-to-day spending against the caps. */
export const getPlanMonth = cache(async (month: YearMonth): Promise<PlanMonth> => {
  const current = currentYearMonth();
  const today = todayInSaoPaulo();
  const { start, end } = monthRange(month);
  const [lines, categoryRows, { nets, uncategorized }, recurringItems, skipped, plans, posted, planned, averages, fundData] = await Promise.all([
    listBudgetLines(),
    db.select({ id: categories.id, name: categories.name, color: categories.color, parentId: categories.parentId }).from(categories).orderBy(asc(categories.name)),
    dayToDayNets(month),
    listRecurringExpenses(),
    listRecurringSkips(),
    month >= current ? listInstallmentPlans() : Promise.resolve([]),
    postedInstallments(month),
    db
      .select({ id: plannedEntries.id, month: plannedEntries.month, direction: plannedEntries.direction, name: plannedEntries.name, amount: plannedEntries.amount })
      .from(plannedEntries)
      .where(and(eq(plannedEntries.month, month), eq(plannedEntries.direction, "out"), isNull(plannedEntries.transactionId)))
      .orderBy(asc(plannedEntries.createdAt)),
    variableAverages(),
    // From the month's start, or today for a future month: the deposits since then are already in the balances.
    fundsWithMovements(start < today ? start : today),
  ]);
  const budget = resolveBudget(lines, [], month);
  const categoryName = new Map(categoryRows.map((c) => [c.id, c.name]));

  const recurring = recurringInMonth(recurringItems, skipped, month);
  const installments: InstallmentInMonth[] = [
    ...posted.map((t) => ({
      key: t.id,
      description: t.description,
      categoryName: t.categoryName,
      number: t.number ?? 0,
      total: t.total ?? 0,
      amount: -t.amount,
      posted: true,
    })),
    // Not imported yet: the open bill of the current month, or the months ahead.
    ...plans.flatMap((p) =>
      p.upcoming
        .filter((u) => u.date.slice(0, 7) === month)
        .map((u) => ({
          key: `${p.key}·${u.number}`,
          description: p.description,
          categoryName: p.categoryId ? (categoryName.get(p.categoryId) ?? null) : null,
          number: u.number,
          total: p.total,
          amount: p.amount,
          posted: false,
        })),
    ),
  ].sort((a, b) => b.amount - a.amount);

  const fundOf = new Map(fundData.holdings.map((h) => [h.externalId, h.fundId]));
  const balances = fundBalances(fundData.holdings);
  const sinceStart = fundContributions(fundData.movements.filter((m) => m.date <= today), fundOf);
  const inMonth = fundContributions(fundData.movements.filter((m) => m.date >= start && m.date < end), fundOf);
  const funds = fundData.funds.map((f): FundInMonth => {
    const balance = balances.get(f.id) ?? 0;
    const value = budget.reserves.get(f.id) ?? null;
    return {
      ...f,
      balance,
      deposited: Math.max(0, inMonth.get(f.id) ?? 0),
      value,
      monthly: fundMonthly(
        { targetAmount: f.targetAmount, targetMonth: f.targetMonth, balance, contributed: sinceStart.get(f.id) ?? 0 },
        month,
        value ? { amount: value.amount, forMonth: value.source === "month" } : null,
      ),
    };
  });

  const { received, spent } = splitNets({ nets, uncategorized });
  const capAmounts = new Map([...budget.caps].map(([id, v]) => [id, v.amount]));
  const plan = monthPlan({
    expectedIncome: budget.income?.amount ?? 0,
    receivedIncome: received,
    fixed: [
      ...recurring,
      ...installments.map((i) => ({ expected: i.amount, actual: i.posted ? i.amount : 0 })),
      ...planned.map((p) => ({ expected: p.amount, actual: 0 })),
    ],
    save: funds.reduce((sum, f) => sum + f.monthly.amount, 0),
    spent,
  });

  return {
    month,
    today: month === current ? today : null,
    income: budget.income,
    received,
    plan,
    recurring,
    installments,
    planned,
    funds,
    saved: [...inMonth.values()].reduce((sum, v) => sum + v, 0),
    caps: capRows({ categories: categoryRows, nets, caps: capAmounts }).map((row) => ({ ...row, value: budget.caps.get(row.categoryId) ?? null })),
    uncapped: categoryRows
      .filter((c) => !budget.caps.has(c.id))
      .map((c) => {
        const own = averages.get(c.id) ?? 0;
        const children = c.parentId === null ? categoryRows.filter((k) => k.parentId === c.id).reduce((s, k) => s + (averages.get(k.id) ?? 0), 0) : 0;
        return { id: c.id, name: c.parentId ? `${categoryName.get(c.parentId) ?? ""} › ${c.name}` : c.name, average: own + children, installments: 0 };
      }),
  };
});
