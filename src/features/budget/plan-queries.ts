import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, categories, investmentMovements, investments, plannedEntries, projects, reserves, transactions } from "@/db/schema";
import { listDebts, type DebtListItem } from "@/features/debts/queries";
import { ownAmount } from "@/features/debts/split-sql";
import { fundBalances, fundContributions, fundCounted, fundMonthly, projectedFundMonthly, type FundMonthly } from "@/features/funds/funds";
import { extendCapacities, fundLever, projectFunds, type ProjectedFund, type Projection } from "@/features/funds/projection";
import type { InstallmentPlan } from "@/features/installments/installments";
import { getSalary, incomeInMonth, type IncomeInMonth } from "@/features/income/queries";
import { paychecksInMonth, type Paycheck } from "@/features/income/payroll";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listBalances, listCardOverviews } from "@/features/month/overview-queries";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { addDays, currentYearMonth, monthRange, shiftYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { resolveCaps, type BudgetValue } from "./budget";
import { allocateFunds, debtsInMonth, monthCapacity, resolveTarget, targetSuggestions } from "./capacity";
import { carrySource, openingCash } from "./carry";
import {
  capRows,
  categorySpending,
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
import { dayToDay, dayToDayAverage, listBudgetLines, listSpendingTargets, variableAverages } from "./queries";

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
  /** Cents a month, for a fund without a deadline. */
  monthlyAmount: number;
  balance: number;
  /** Net deposits in the month (buys − sells), positive cents. */
  deposited: number;
  /** What the fund asks of the month: its pace (`monthly.amount`). */
  monthly: FundMonthly;
  /** What it gets of what the month can set aside, in the funds' order (0 for a past month). */
  suggested: number;
  /** What it takes from the month: the larger of suggested and deposited; only deposited once the month is over. */
  counted: number;
};

/** What a category spent before, to suggest a cap (positive cents, with its subcategories when top-level). */
export type CapHints = {
  /** Monthly day-to-day average of the last months. */
  average: number;
  /** The month before's day-to-day spending. */
  lastMonth: number;
};

export type PlanCap = CapRow & CapHints & { value: BudgetValue | null };

/** What a month brings from the one before. */
export type Carry =
  | {
      source: "actual";
      amount: number;
      /** Checking balances at the last sync. */
      cash: number;
      /** What the cards owe: unpaid bills and the open ones. */
      cardDebt: number;
      /** Movements since the month started, undone to reach its first day. */
      movedSince: number;
      syncedAt: Date;
    }
  | { source: "projected"; amount: number };

/** Free cash when `month` started (see `openingCash`), or null without Open Finance balances. */
const actualCarry = cache(async (month: YearMonth): Promise<Carry | null> => {
  const [balances, cards] = await Promise.all([listBalances(), listCardOverviews()]);
  if (balances.length === 0) return null;
  const accountIds = [...balances.map((b) => b.id), ...cards.map((c) => c.id)];
  const [moved] = await db
    .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)` })
    .from(transactions)
    .where(and(inArray(transactions.accountId, accountIds), gte(transactions.date, monthRange(month).start)));
  const cash = balances.reduce((sum, b) => sum + b.balance, 0);
  const cardDebt = cards.reduce((sum, c) => sum + c.openAmount + c.unpaid.reduce((s, u) => s + u.owed, 0), 0);
  const movedSince = Number(moved?.total ?? 0);
  return {
    source: "actual",
    amount: openingCash({ cash, cardDebt, movedSince }),
    cash,
    cardDebt,
    movedSince,
    syncedAt: new Date(Math.max(...balances.map((b) => b.updatedAt.getTime()))),
  };
});

/** The carry of `month`: real for the current month and earlier, what the current one has left for the next. */
async function carryOf(month: YearMonth, current: YearMonth): Promise<Carry | null> {
  const source = carrySource(month, current);
  if (source === "actual") return actualCarry(month);
  if (source === "projected") return { source, amount: (await getPlanMonth(current)).plan.left };
  return null;
}

/** Money that came in outside the paychecks, by category (null: uncategorized). */
export type IncomeExtra = { categoryId: string | null; name: string; color: string | null; amount: number };

export type PlanMonth = {
  month: YearMonth;
  /** Null for months other than the current one. */
  today: IsoDate | null;
  income: IncomeInMonth & { extras: IncomeExtra[] };
  carry: Carry | null;
  /** Everything that came in (day-to-day inflows by net). */
  received: number;
  plan: MonthPlan;
  recurring: RecurringInMonth[];
  installments: InstallmentInMonth[];
  planned: PlannedInMonth[];
  funds: FundInMonth[];
  /** Net deposits into all funds in the month. */
  saved: number;
  /** What the funds ask of the month (their paces); `plan.save` is what they take (see `FundInMonth.counted`). */
  asked: number;
  /** The day-to-day spending target in force; without one set, the recent average stands in. */
  target: { amount: number; value: BudgetValue | null; average: number };
  /** Carry + income − fixed − target: what the month can set aside (negative when not even the target fits). */
  capacity: number;
  /** Capacity no fund took: it stays in the Livre. */
  slack: number;
  /** Deposits past what fit (deposited − suggested, per fund): they came out of the day-to-day money. */
  overSaved: number;
  /** Open debts with a due date that count in the month (current month and ahead). */
  debts: { payable: DebtListItem[]; receivable: DebtListItem[] };
  caps: PlanCap[];
  /** Categories without a cap in force, with what they spent before, to add one. */
  uncapped: ({ id: string; name: string } & CapHints)[];
};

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
    .where(dayToDay(monthRange(month).start, monthRange(month).end))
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
      .where(dayToDay(monthRange(month).start, monthRange(month).end))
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
        monthlyAmount: reserves.monthlyAmount,
      })
      .from(reserves)
      .orderBy(asc(reserves.priority), asc(reserves.name)),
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
function fundsInMonth(fundData: FundData, month: YearMonth, today: IsoDate): { funds: Omit<FundInMonth, "suggested" | "counted">[]; saved: number } {
  const current = today.slice(0, 7);
  const ahead = month > current;
  const since = monthRange(ahead ? current : month).start;
  const { start, end } = monthRange(month);
  const fundOf = new Map(fundData.holdings.map((h) => [h.externalId, h.fundId]));
  const balances = fundBalances(fundData.holdings);
  const sinceStart = fundContributions(fundData.movements.filter((m) => m.date >= since && m.date <= today), fundOf);
  const inMonth = fundContributions(ahead ? [] : fundData.movements.filter((m) => m.date >= start && m.date < end), fundOf);
  const funds = fundData.funds.map((f) => {
    const balance = balances.get(f.id) ?? 0;
    const input = { ...f, balance, contributed: sinceStart.get(f.id) ?? 0 };
    const deposited = Math.max(0, inMonth.get(f.id) ?? 0);
    const monthly = ahead ? projectedFundMonthly(input, current, month) : fundMonthly(input, month);
    return { ...f, balance, deposited, monthly };
  });
  return { funds, saved: [...inMonth.values()].reduce((sum, v) => sum + v, 0) };
}

/** The month's plan: income, Fixos item by item, each fund's amount, and the day-to-day spending against the caps. */
export const getPlanMonth = cache(async (month: YearMonth): Promise<PlanMonth> => {
  const current = currentYearMonth();
  const today = todayInSaoPaulo();
  const { start } = monthRange(month);
  const [lines, targetLines, average, debts, categoryRows, { nets, uncategorized }, previous, recurringItems, skipped, plans, posted, planned, averages, fundData] = await Promise.all([
    listBudgetLines(),
    listSpendingTargets(),
    dayToDayAverage(),
    month >= current ? listDebts() : Promise.resolve([]),
    db.select({ id: categories.id, name: categories.name, color: categories.color, parentId: categories.parentId }).from(categories).orderBy(asc(categories.name)),
    dayToDayNets(month),
    dayToDayNets(shiftYearMonth(month, -1)),
    listRecurringExpenses(),
    listRecurringSkips(),
    month >= current ? listInstallmentPlans() : Promise.resolve([]),
    postedInstallments(month),
    openPlanned(month, month),
    variableAverages(),
    // From the month's start, or the current month's for a month ahead: the deposits since then are already in the balances.
    fundsWithMovements(month < current ? start : monthRange(current).start),
  ]);
  const caps = resolveCaps(lines, month);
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

  const { funds: baseFunds, saved } = fundsInMonth(fundData, month, today);
  const lastMonth = categorySpending(categoryRows, previous.nets);
  const hintsOf = (id: string, parentId: string | null): CapHints => ({
    average:
      (averages.get(id) ?? 0) + (parentId === null ? categoryRows.filter((k) => k.parentId === id).reduce((s, k) => s + (averages.get(k.id) ?? 0), 0) : 0),
    lastMonth: lastMonth.get(id) ?? 0,
  });

  const { received, spent } = splitNets({ nets, uncategorized });
  const [income, carry] = await Promise.all([incomeInMonth(month, current, received), carryOf(month, current)]);
  const salaryCategoryId = (await getSalary())?.category?.id ?? null;
  const extras: IncomeExtra[] = [
    ...categoryRows
      .filter((c) => c.id !== salaryCategoryId && (nets.get(c.id) ?? 0) > 0)
      .map((c) => ({ categoryId: c.id, name: c.name, color: c.color, amount: nets.get(c.id)! })),
    ...(uncategorized.inflow > 0 ? [{ categoryId: null, name: "Sem categoria", color: null, amount: uncategorized.inflow }] : []),
  ].sort((a, b) => b.amount - a.amount);
  const capAmounts = new Map([...caps].map(([id, v]) => [id, v.amount]));
  const { payable, receivable } = debtsInMonth(debts, month, current);
  const fixedItems = [
    ...recurring,
    ...installments.map((i) => ({ expected: i.amount, actual: i.posted ? i.amount : 0 })),
    ...planned.map((p) => ({ expected: p.amount, actual: 0 })),
    ...payable.map((d) => ({ expected: d.remaining, actual: 0 })),
  ];
  const incomeTotal = income.income + receivable.reduce((sum, d) => sum + d.remaining, 0);
  const targetValue = resolveTarget(targetLines, month);
  const target = { amount: targetValue?.amount ?? targetSuggestions(average).average, value: targetValue, average };
  const capacity = monthCapacity({
    carry: carry?.amount ?? 0,
    income: incomeTotal,
    fixed: fixedItems.reduce((sum, item) => sum + Math.max(item.expected, item.actual), 0),
    target: target.amount,
  });

  // What each fund gets: the current month splits its capacity in the funds' order; a month
  // ahead takes its share from the projection (the months before it as planned).
  const past = month < current;
  let paces = new Map(baseFunds.map((f) => [f.id, f.monthly.amount]));
  let shares: Map<string, number>;
  if (month > current) {
    const projected = (await getUpcoming()).projection.plan.months.find((m) => m.month === month);
    paces = projected?.asks ?? paces;
    shares = projected?.allocation ?? new Map();
  } else {
    shares = allocateFunds(capacity, baseFunds.map((f) => ({ id: f.id, asks: f.monthly.amount }))).byFund;
  }
  const funds = baseFunds.map((f): FundInMonth => {
    const suggested = past ? 0 : (shares.get(f.id) ?? 0);
    return {
      ...f,
      monthly: { ...f.monthly, amount: paces.get(f.id) ?? f.monthly.amount },
      suggested,
      counted: fundCounted({ asked: suggested, deposited: f.deposited, past }),
    };
  });
  const plan = monthPlan({
    carry: carry?.amount ?? 0,
    income: incomeTotal,
    fixed: fixedItems,
    save: funds.reduce((sum, f) => sum + f.counted, 0),
    spent,
  });

  return {
    month,
    today: month === current ? today : null,
    income: { ...income, extras },
    carry,
    received,
    plan,
    recurring,
    installments,
    planned,
    funds,
    saved,
    asked: funds.reduce((sum, f) => sum + f.monthly.amount, 0),
    target,
    capacity,
    slack: past ? 0 : Math.max(0, Math.max(0, capacity) - funds.reduce((sum, f) => sum + f.suggested, 0)),
    overSaved: past ? 0 : funds.reduce((sum, f) => sum + Math.max(0, f.deposited - f.suggested), 0),
    debts: { payable, receivable },
    caps: capRows({ categories: categoryRows, nets, caps: capAmounts }).map((row) => ({
      ...row,
      value: caps.get(row.categoryId) ?? null,
      ...hintsOf(row.categoryId, row.parentId),
    })),
    uncapped: categoryRows
      .filter((c) => !caps.has(c.id))
      .map((c) => ({
        id: c.id,
        name: c.parentId ? `${categoryName.get(c.parentId) ?? ""} › ${c.name}` : c.name,
        ...hintsOf(c.id, c.parentId),
      })),
  };
});

export type UpcomingMonth = {
  month: YearMonth;
  /** Only the first month: what the current one has left today. */
  carry: number | null;
  /** The expected paychecks plus the receivables due. */
  income: number;
  /** The expected paychecks that make the income. */
  paychecks: Paycheck[];
  recurring: number;
  installments: InstallmentsInMonth;
  planned: PlannedInMonth[];
  /** Open debts due in the month. */
  debts: { payable: DebtListItem[]; receivable: DebtListItem[] };
  /** Recurring + installments + planned + payables. */
  fixed: number;
  /** The day-to-day spending target in force. */
  target: number;
  /** Carry + income − fixed − target; `realCapacity` with the recent average instead of the target. */
  capacity: number;
  realCapacity: number;
  /** What each fund gets, by id, in the funds' order. */
  allocation: Map<string, number>;
  /** Their sum. */
  save: number;
  /** Carry + income − fixed − save: the target plus the slack (less when not even the target fits). */
  free: number;
};

export type UpcomingPlan = InstallmentPlan & { account: { name: string; color: string } };

export type FundOutlook = {
  /** The funds month by month with the target (`plan`) and with the recent average (`real`), 60 months from the current one. */
  plan: Projection;
  real: Projection;
  /** How much less to spend each month for each deadline fund to arrive on time (0 when it does; null without a deadline or out of reach). */
  levers: Map<string, number | null>;
  /** The recent day-to-day average behind `real`. */
  average: number;
};

export type Upcoming = {
  /** The 12 months after the current one. */
  months: UpcomingMonth[];
  /** Purchases still being paid in installments, with their card. */
  plans: UpcomingPlan[];
  /** Planned expenses from the current month on. */
  planned: PlannedInMonth[];
  /** The recurring outflows of next month, as a sample of what comes every month. */
  recurring: RecurringInMonth[];
  projection: FundOutlook;
};

/** Months detailed ahead, and months the funds are projected over. */
const HORIZON = 12;
const PROJECTION = 60;

/**
 * The months after the current one with what is already committed in each and what is left to
 * set aside, and the funds projected from the current month on: each month's capacity split in
 * the funds' order, with the target and with the recent average. Past the detailed months a
 * typical month (salary only) repeats.
 */
export const getUpcoming = cache(async (): Promise<Upcoming> => {
  const current = currentYearMonth();
  const months = Array.from({ length: HORIZON }, (_, i) => shiftYearMonth(current, i + 1));
  const [now, recurringItems, skipped, plans, planned, accountRows, salary, targetLines, average, debts] = await Promise.all([
    getPlanMonth(current),
    listRecurringExpenses(),
    listRecurringSkips(),
    listInstallmentPlans(),
    openPlanned(current, months.at(-1)!),
    db.select({ id: accounts.id, name: accounts.name, color: accounts.color }).from(accounts),
    getSalary(),
    listSpendingTargets(),
    dayToDayAverage(),
    listDebts(),
  ]);
  const accountById = new Map(accountRows.map((a) => [a.id, a]));
  const fallbackTarget = targetSuggestions(average).average;

  const base = months.map((month) => {
    const recurring = recurringInMonth(recurringItems, skipped, month).reduce((sum, r) => sum + r.expected, 0);
    const installments = installmentsInMonth(plans, month);
    const plannedHere = planned.filter((p) => p.month === month);
    const paychecks = salary ? paychecksInMonth(salary.gross, month, salary.vacations) : [];
    const monthDebts = debtsInMonth(debts, month, current);
    const carry = month === months[0] ? now.plan.left : null;
    const income = paychecks.reduce((sum, p) => sum + p.amount, 0) + monthDebts.receivable.reduce((sum, d) => sum + d.remaining, 0);
    const fixed =
      recurring + installments.amount + plannedHere.reduce((sum, p) => sum + p.amount, 0) + monthDebts.payable.reduce((sum, d) => sum + d.remaining, 0);
    const target = resolveTarget(targetLines, month)?.amount ?? fallbackTarget;
    const flows = { carry: carry ?? 0, income, fixed };
    return {
      month,
      carry,
      income,
      paychecks,
      recurring,
      installments,
      planned: plannedHere,
      debts: monthDebts,
      fixed,
      target,
      capacity: monthCapacity({ ...flows, target }),
      realCapacity: monthCapacity({ ...flows, target: average }),
    };
  });

  // From the current month, whose deposits so far are already in the balances.
  const funds: ProjectedFund[] = now.funds.map((f) => ({
    id: f.id,
    targetAmount: f.targetAmount,
    targetMonth: f.targetMonth,
    monthlyAmount: f.monthlyAmount,
    balance: f.balance,
    contributed: f.deposited,
  }));
  const steady = [...base].reverse().find((m) => m.paychecks.every((p) => p.kind === "salary" && !p.vacationId)) ?? base.at(-1)!;
  const planMonths = extendCapacities(
    [{ month: current, capacity: now.capacity }, ...base.map((m) => ({ month: m.month, capacity: m.capacity }))],
    PROJECTION,
    steady.capacity,
  );
  const realMonths = extendCapacities(
    [{ month: current, capacity: now.capacity + now.target.amount - average }, ...base.map((m) => ({ month: m.month, capacity: m.realCapacity }))],
    PROJECTION,
    steady.realCapacity,
  );
  const plan = projectFunds(funds, planMonths);
  const real = projectFunds(funds, realMonths);
  const levers = new Map(funds.map((f) => [f.id, fundLever(funds, planMonths, f.id)]));

  return {
    months: base.map((m): UpcomingMonth => {
      const allocation = plan.months.find((p) => p.month === m.month)?.allocation ?? new Map<string, number>();
      const save = [...allocation.values()].reduce((sum, v) => sum + v, 0);
      return { ...m, allocation, save, free: (m.carry ?? 0) + m.income - m.fixed - save };
    }),
    plans: plans.map((p) => ({ ...p, account: accountById.get(p.accountId) ?? { name: "Cartão", color: "#71717a" } })),
    planned,
    recurring: recurringInMonth(recurringItems, skipped, months[0]!),
    projection: { plan, real, levers, average },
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
