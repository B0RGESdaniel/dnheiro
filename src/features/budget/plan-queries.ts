import "server-only";
import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, lte, not, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, categories, investmentMovements, investments, plannedEntries, projects, reserves, transactions } from "@/db/schema";
import { ownAmount } from "@/features/debts/split-sql";
import { fundBalances, fundContributions, fundMonthly, projectedFundMonthly, type FundMonthly } from "@/features/funds/funds";
import type { InstallmentPlan } from "@/features/installments/installments";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { addDays, currentYearMonth, monthRange, shiftYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { resolveBudget, type BudgetLine, type BudgetValue } from "./budget";
import {
  capRows,
  dailySpent,
  installmentsInMonth,
  monthPlan,
  recurringInMonth,
  splitNets,
  type CapRow,
  type InstallmentsInMonth,
  type MonthPlan,
  type RecurringInMonth,
} from "./plan";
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

export type FundInMonth = {
  id: string;
  name: string;
  color: string;
  /** Where new holdings fall (Investimentos). */
  isDefault: boolean;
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
 * The month's day-to-day transactions: what Fixos and the funds already cover is left out —
 * transfers, recurring and installment outflows, expenses paid with a fund's money and the
 * transactions of a planned expense.
 */
function dayToDay(month: YearMonth) {
  const { start, end } = monthRange(month);
  return and(
    gte(transactions.date, start),
    lt(transactions.date, end),
    eq(transactions.isTransfer, false),
    isNull(transactions.paidByFundId),
    or(gt(transactions.amount, 0), and(isNull(transactions.recurringExpenseId), or(isNull(transactions.installmentTotal), lt(transactions.installmentTotal, 2)))),
    sql`not exists (select 1 from ${plannedEntries} where ${plannedEntries.transactionId} = ${transactions.id})`,
  );
}

/** Day-to-day money of the month by category (signed cents, my part). */
const dayToDayNets = cache(async (month: YearMonth) => {
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      net: sql<string>`coalesce(sum(${ownAmount}), 0)`,
      inflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} > 0), 0)`,
      outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
    })
    .from(transactions)
    .where(dayToDay(month))
    .groupBy(transactions.categoryId);
  const nets = new Map<string, number>();
  let uncategorized = { inflow: 0, outflow: 0 };
  for (const r of rows) {
    if (r.categoryId) nets.set(r.categoryId, Number(r.net));
    else uncategorized = { inflow: Number(r.inflow), outflow: Number(r.outflow) };
  }
  return { nets, uncategorized };
});

/** Day-to-day spending of the month accumulated day by day (index 0 = day 1), as in the plan's `spent`. */
export const getDailySpent = cache(async (month: YearMonth): Promise<number[]> => {
  const { end } = monthRange(month);
  const [{ nets }, rows] = await Promise.all([
    dayToDayNets(month),
    db
      .select({
        date: transactions.date,
        categoryId: transactions.categoryId,
        net: sql<string>`coalesce(sum(${ownAmount}), 0)`,
        outflow: sql<string>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)`,
      })
      .from(transactions)
      .where(dayToDay(month))
      .groupBy(transactions.date, transactions.categoryId),
  ]);
  const days = Number(addDays(end, -1).slice(8, 10));
  return dailySpent(
    rows.map((r) => ({ date: r.date, categoryId: r.categoryId, net: Number(r.net), outflow: Number(r.outflow) })),
    nets,
    days,
  );
});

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
      .select({
        id: reserves.id,
        name: reserves.name,
        color: reserves.color,
        isDefault: reserves.isDefault,
        targetAmount: reserves.targetAmount,
        targetMonth: reserves.targetMonth,
      })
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

/** Planned expenses not linked to a transaction yet, in [from, to] (months). */
async function openPlanned(from: YearMonth, to: YearMonth): Promise<PlannedInMonth[]> {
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
        eq(plannedEntries.direction, "out"),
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

type FundData = Awaited<ReturnType<typeof fundsWithMovements>>;

/**
 * Each fund in `month`, and the month's net deposits into all of them. `fundData` holds the
 * movements from the start of `month` or of the current month, whichever is earlier. A month
 * ahead takes the months before it as deposited.
 */
function fundsInMonth(fundData: FundData, lines: BudgetLine[], month: YearMonth, today: IsoDate): { funds: FundInMonth[]; saved: number } {
  const current = today.slice(0, 7);
  const ahead = month > current;
  const since = monthRange(ahead ? current : month).start;
  const { start, end } = monthRange(month);
  const fundOf = new Map(fundData.holdings.map((h) => [h.externalId, h.fundId]));
  const balances = fundBalances(fundData.holdings);
  const sinceStart = fundContributions(fundData.movements.filter((m) => m.date >= since && m.date <= today), fundOf);
  const inMonth = fundContributions(ahead ? [] : fundData.movements.filter((m) => m.date >= start && m.date < end), fundOf);
  const typed = (fundId: string, m: YearMonth) => {
    const value = resolveBudget(lines, [], m).reserves.get(fundId);
    return value ? { amount: value.amount, forMonth: value.source === "month" } : null;
  };
  const budget = resolveBudget(lines, [], month);
  const funds = fundData.funds.map((f): FundInMonth => {
    const balance = balances.get(f.id) ?? 0;
    const input = { targetAmount: f.targetAmount, targetMonth: f.targetMonth, balance, contributed: sinceStart.get(f.id) ?? 0 };
    return {
      ...f,
      balance,
      deposited: Math.max(0, inMonth.get(f.id) ?? 0),
      value: budget.reserves.get(f.id) ?? null,
      monthly: ahead ? projectedFundMonthly(input, current, month, (m) => typed(f.id, m)) : fundMonthly(input, month, typed(f.id, month)),
    };
  });
  return { funds, saved: [...inMonth.values()].reduce((sum, v) => sum + v, 0) };
}

/** The month's plan: income, Fixos item by item, each fund's amount, and the day-to-day spending against the caps. */
export const getPlanMonth = cache(async (month: YearMonth): Promise<PlanMonth> => {
  const current = currentYearMonth();
  const today = todayInSaoPaulo();
  const { start } = monthRange(month);
  const [lines, categoryRows, { nets, uncategorized }, recurringItems, skipped, plans, posted, planned, averages, fundData] = await Promise.all([
    listBudgetLines(),
    db.select({ id: categories.id, name: categories.name, color: categories.color, parentId: categories.parentId }).from(categories).orderBy(asc(categories.name)),
    dayToDayNets(month),
    listRecurringExpenses(),
    listRecurringSkips(),
    month >= current ? listInstallmentPlans() : Promise.resolve([]),
    postedInstallments(month),
    openPlanned(month, month),
    variableAverages(),
    // From the month's start, or the current month's for a month ahead: the deposits since then are already in the balances.
    fundsWithMovements(month < current ? start : monthRange(current).start),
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

  const { funds, saved } = fundsInMonth(fundData, lines, month, today);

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
    saved,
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

export type UpcomingMonth = {
  month: YearMonth;
  income: number;
  recurring: number;
  installments: InstallmentsInMonth;
  planned: PlannedInMonth[];
  save: number;
  free: number;
};

export type UpcomingPlan = InstallmentPlan & { account: { name: string; color: string } };

export type Upcoming = {
  months: UpcomingMonth[];
  /** Purchases still being paid in installments, with their card. */
  plans: UpcomingPlan[];
  /** Planned expenses from the current month on. */
  planned: PlannedInMonth[];
  /** The recurring outflows of next month, as a sample of what comes every month. */
  recurring: RecurringInMonth[];
};

/** The `count` months after the current one, each with what is already committed in it. */
export const getUpcoming = cache(async (count: number): Promise<Upcoming> => {
  const today = todayInSaoPaulo();
  const current = currentYearMonth();
  const months = Array.from({ length: count }, (_, i) => shiftYearMonth(current, i + 1));
  const [lines, recurringItems, skipped, plans, planned, fundData, accountRows] = await Promise.all([
    listBudgetLines(),
    listRecurringExpenses(),
    listRecurringSkips(),
    listInstallmentPlans(),
    openPlanned(current, months.at(-1)!),
    fundsWithMovements(monthRange(current).start),
    db.select({ id: accounts.id, name: accounts.name, color: accounts.color }).from(accounts),
  ]);
  const accountById = new Map(accountRows.map((a) => [a.id, a]));

  return {
    months: months.map((month): UpcomingMonth => {
      const recurring = recurringInMonth(recurringItems, skipped, month).reduce((sum, r) => sum + r.expected, 0);
      const installments = installmentsInMonth(plans, month);
      const plannedHere = planned.filter((p) => p.month === month);
      const save = fundsInMonth(fundData, lines, month, today).funds.reduce((sum, f) => sum + f.monthly.amount, 0);
      const plan = monthPlan({
        expectedIncome: resolveBudget(lines, [], month).income?.amount ?? 0,
        receivedIncome: 0,
        fixed: [recurring, installments.amount, ...plannedHere.map((p) => p.amount)].map((expected) => ({ expected, actual: 0 })),
        save,
        spent: 0,
      });
      return { month, income: plan.income, recurring, installments, planned: plannedHere, save, free: plan.free };
    }),
    plans: plans.map((p) => ({ ...p, account: accountById.get(p.accountId) ?? { name: "Cartão", color: "#71717a" } })),
    planned,
    recurring: recurringInMonth(recurringItems, skipped, months[0]!),
  };
});

/** A transaction that may be the purchase of a planned expense. */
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
