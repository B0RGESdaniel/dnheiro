import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, FINANCE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { and, eq, gte, inArray, isNull, lt, min, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, accountSnapshots, categories, investmentMovements, transactions } from "@/db/schema";
import { listBalances, listCardOverviews } from "@/features/accounts/overview-queries";
import { resolveCaps } from "@/features/budget/budget";
import { listBudgetCategories, listBudgetLines, readBudgetCategories, readCategoryGroups, spendingIn } from "@/features/budget/queries";
import { getCashFlow } from "@/features/cash-flow/queries";
import { goalPace } from "@/features/goals/goals";
import { getGoalsOverview } from "@/features/goals/queries";
import { listInstallmentPlans } from "@/features/installments/queries";
import { chargeEntries } from "@/features/recurring/charges";
import { listRecurringExpenses, listRecurringSkips } from "@/features/recurring/queries";
import { ownAmount } from "@/features/splits/split-sql";
import { addDays, currentYearMonth, monthRange, shiftYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { buildMonthFacts, monthsOf, type CompositionKind, type HistoryWindow, type MonthFacts, type SpendingRow } from "./history";
import {
  ESTIMATE_MONTHS,
  average,
  capacityByMonth,
  commitmentsByMonth,
  freedByMonth,
  goalAsks,
  planMonth,
  planVsUsual,
  balanceCut,
  type BalanceInput,
  projectBalance,
  restOfMonth,
  usualIncomeDay,
  type BalanceCard,
  type BalancePoint,
  type CapacityRow,
  type CommitPlan,
  type MonthCommitments,
  type MonthLow,
  type MonthPlan,
  type PlanGap,
} from "./projection";

const monthOf = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;

/** Mutually exclusive, in this order: an installment, else a recurring occurrence, else the rest. */
const kindOf = sql<CompositionKind>`case
  when ${transactions.installmentTotal} >= 2 then 'installments'
  when ${transactions.recurringExpenseId} is not null then 'recurring'
  else 'other' end`;

/** Each month of the window: spending (accrual, budget basis), income (cash) and net deposits into investments. */
export const getMonthFacts = cached(async (_key: CacheKey, from: YearMonth, to: YearMonth): Promise<MonthFacts[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const start = monthRange(from).start;
  const end = monthRange(to).end;
  const [spending, income, invested, categories, groups] = await Promise.all([
    db
      .select({ month: monthOf, categoryId: transactions.categoryId, kind: kindOf, net: sql<string>`sum(${ownAmount})` })
      .from(transactions)
      .where(spendingIn(start, end))
      .groupBy(monthOf, transactions.categoryId, kindOf),
    db
      .select({ month: monthOf, total: sql<string>`sum(${ownAmount})` })
      .from(transactions)
      .where(and(gte(transactions.date, start), lt(transactions.date, end), eq(transactions.kind, "income")))
      .groupBy(monthOf),
    db
      .select({
        month: sql<string>`to_char(${investmentMovements.date}, 'YYYY-MM')`,
        total: sql<string>`sum(case when ${investmentMovements.type} = 'BUY' then ${investmentMovements.amount} else -${investmentMovements.amount} end)`,
      })
      .from(investmentMovements)
      .where(and(gte(investmentMovements.date, start), lt(investmentMovements.date, end), inArray(investmentMovements.type, ["BUY", "SELL"])))
      .groupBy(sql`1`),
    readBudgetCategories(),
    readCategoryGroups(),
  ]);
  return buildMonthFacts({
    months: monthsOf({ from, to }),
    spending: spending.map((r): SpendingRow => ({ month: r.month, categoryId: r.categoryId, kind: r.kind, net: Number(r.net) })),
    income: new Map(income.map((r) => [r.month, Number(r.total)])),
    invested: new Map(invested.map((r) => [r.month, Number(r.total)])),
    categories,
    groupIds: new Set(groups.map((g) => g.id)),
  });
});

/** The month of the oldest transaction: a comparison before it has no data. Null when there is none. */
export const getFirstMonth = cached(async (_key: CacheKey): Promise<YearMonth | null> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const [row] = await db.select({ first: min(transactions.date) }).from(transactions);
  return row?.first ? row.first.slice(0, 7) : null;
});

/** Facts of a window and, beside it, of the one it is compared with (null when there is no data for it). */
export async function getHistory(window: HistoryWindow, comparison: HistoryWindow | null) {
  const [facts, before] = await Promise.all([
    getMonthFacts(window.from, window.to),
    comparison ? getMonthFacts(comparison.from, comparison.to) : Promise.resolve(null),
  ]);
  return { facts, before };
}

/** Months ahead of the current one in Projeções. */
export const PROJECTION_MONTHS = 6;
/** Days of real checking balance before today, drawn solid before the scenario. */
const PAST_DAYS = 30;

export type ProjectedMonth = {
  month: YearMonth;
  /** What already happened (closed months, and the current one so far). */
  realized: { income: number; spent: number };
  /** Known commitments still to come (recurring items, installments). */
  known: number;
  /** Estimated: the variable spending and the income still to come; null without history. */
  estimated: { income: number; spent: number } | null;
};

export type Projections = {
  today: IsoDate;
  /** The closed months behind the estimates; empty without history. */
  basis: YearMonth[];
  /** Null without history. */
  income: { monthly: number; day: number } | null;
  variable: { monthly: number; debitShare: number } | null;
  balance: {
    today: number;
    past: BalancePoint[];
    points: BalancePoint[];
    lows: MonthLow[];
    known: { date: IsoDate; amount: number; label: string }[];
    /** Less variable spending per month that keeps the scenario above zero (0 = it already is); null when even none wouldn't. */
    cut: number | null;
    /** The scenario's lowest point with no variable spending at all: what the known commitments alone do. */
    fixedLow: number;
  };
  /** Closed basis months, the current one and the ones ahead. */
  months: ProjectedMonth[];
  /** The current month and the ones ahead: whole months (the current one counts what already happened). */
  commitments: (Omit<MonthCommitments, "byCategory"> & { total: number })[];
  freed: { month: YearMonth; amount: number; names: string[] }[];
  /** What the active goals ask, from the current month on (the current one: what is still missing). */
  goals: number[];
  /** From the next month: what can be set aside against what the goals ask; null without history. */
  capacity: CapacityRow[] | null;
  /** Next month's plan; null without income history. */
  plan: (MonthPlan & { names: Map<string, string>; gaps: PlanGap[] }) | null;
};

const variableKind = and(
  or(isNull(transactions.installmentTotal), lt(transactions.installmentTotal, 2)),
  isNull(transactions.recurringExpenseId),
);

/** Projeções' estimates and commitments (PRODUCT.md, Insights). Nothing is stored. */
export const getProjections = cache(async (): Promise<Projections> => {
  const today = todayInSaoPaulo();
  const current = currentYearMonth();
  const months = Array.from({ length: PROJECTION_MONTHS + 1 }, (_, i) => shiftYearMonth(current, i));
  const end = addDays(monthRange(months.at(-1)!).end, -1);
  const first = await getFirstMonth();
  const basisFrom = shiftYearMonth(current, -ESTIMATE_MONTHS);
  const from = first && first > basisFrom ? first : basisFrom;
  const basis = first && from < current ? monthsOf({ from, to: shiftYearMonth(current, -1) }) : [];
  const basisStart = monthRange(basis[0] ?? current).start;
  const monthStart = monthRange(current).start;

  const [facts, incomeRows, byAccount, balances, past, flow, recurring, skipped, plans, cards, goals, lines, cats] = await Promise.all([
    getMonthFacts(basis[0] ?? current, current),
    db
      .select({ date: transactions.date, amount: sql<string>`${ownAmount}` })
      .from(transactions)
      .where(and(gte(transactions.date, basisStart), lt(transactions.date, monthStart), eq(transactions.kind, "income"))),
    // Who pays the variable spending: checking (leaves at once) or each card (leaves on its bill).
    db
      .select({ accountId: transactions.accountId, type: accounts.type, spent: sql<string>`-sum(${ownAmount})` })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(spendingIn(basisStart, monthStart), variableKind, lt(transactions.amount, 0), or(isNull(categories.id), eq(categories.excluded, false))))
      .groupBy(transactions.accountId, accounts.type),
    listBalances(),
    db
      .select({ date: accountSnapshots.date, balance: sql<string>`sum(${accountSnapshots.balance})` })
      .from(accountSnapshots)
      .innerJoin(accounts, eq(accounts.id, accountSnapshots.accountId))
      .where(and(gte(accountSnapshots.date, addDays(today, -PAST_DAYS)), lt(accountSnapshots.date, today), eq(accounts.type, "checking"), eq(accounts.countsAsInvestment, false)))
      .groupBy(accountSnapshots.date)
      .orderBy(accountSnapshots.date),
    getCashFlow(end),
    listRecurringExpenses(),
    listRecurringSkips(),
    listInstallmentPlans(),
    listCardOverviews(),
    getGoalsOverview(),
    listBudgetLines(),
    listBudgetCategories(),
  ]);

  const closed = facts.filter((f) => f.month < current);
  const now = facts.find((f) => f.month === current)!;
  const monthlyIncome = average(closed.filter((f) => f.income > 0).map((f) => f.income));
  const day = usualIncomeDay(incomeRows.map((r) => ({ date: r.date, amount: Number(r.amount) })));
  const income = monthlyIncome !== null && day !== null ? { monthly: monthlyIncome, day } : null;
  const monthlyVariable = average(closed.map((f) => f.composition.other));

  const spentBy = byAccount.map((r) => ({ ...r, spent: Math.max(0, Number(r.spent)) }));
  const total = spentBy.reduce((sum, r) => sum + r.spent, 0);
  const cardDays = new Map(cards.flatMap((c) => (c.closingDay && c.dueDay ? [[c.id, { closingDay: c.closingDay, dueDay: c.dueDay, expectedClose: c.expectedClose }] as const] : [])));
  // Spending on a card without closing and due days can't be placed on a bill: it counts as debit.
  const onCards = spentBy.filter((r) => r.type === "credit" && cardDays.has(r.accountId));
  const cardTotal = onCards.reduce((sum, r) => sum + r.spent, 0);
  const debitShare = total > 0 ? 1 - cardTotal / total : 1;
  const balanceCards: BalanceCard[] = onCards.map((r) => ({ ...cardDays.get(r.accountId)!, share: r.spent / cardTotal }));
  const variable = monthlyVariable !== null && basis.length > 0 ? { monthly: Math.max(0, monthlyVariable), debitShare } : null;

  const commitPlans: CommitPlan[] = plans.map((p) => ({ categoryId: p.categoryId, amount: p.amount, description: p.description, upcoming: p.upcoming }));
  const commits = commitmentsByMonth({
    months,
    recurring: recurring.flatMap((r) => chargeEntries(r, skipped.get(r.id)).map((c) => ({ ...c, categoryId: r.categoryId }))),
    plans: commitPlans,
  });

  const active = goals.goals.filter((g) => g.state === "active");
  const asks = goalAsks(
    active.map((g) => ({
      saved: g.saved,
      remainingThisMonth: Math.max(0, g.pace.ask - Math.max(0, g.savedThisMonth)),
      askIn: (saved: number, month: YearMonth) => goalPace(g, saved, month).ask,
    })),
    months,
  );

  const balanceToday = balances.reduce((sum, b) => sum + b.balance, 0);
  const scenario: BalanceInput = {
    today,
    end,
    balance: balanceToday,
    known: flow.events.map((e) => ({ date: e.date, amount: e.amount })),
    income: income && { ...income, receivedThisMonth: now.income },
    variable: variable && { ...variable, spentThisMonth: now.composition.other, cards: balanceCards },
    goals: asks,
  };
  const { points, lows } = projectBalance(scenario);
  // In memory, no query: whether going below zero depends on the variable-spending estimate.
  const fixedLow = Math.min(...projectBalance({ ...scenario, variable: null }).points.map((p) => p.balance));

  // The current month's commitments as a whole month: what was already paid plus what is still to come.
  const commitments = commits.map((c) => {
    const paid = c.month === current ? { recurring: now.composition.recurring, installments: now.composition.installments } : { recurring: 0, installments: 0 };
    const recurringTotal = c.recurring + paid.recurring;
    const installmentsTotal = c.installments + paid.installments;
    return { month: c.month, recurring: recurringTotal, installments: installmentsTotal, total: recurringTotal + installmentsTotal };
  });

  const next = months[1]!;
  const excluded = new Set(cats.filter((c) => c.excluded).map((c) => c.id));
  const budgets = new Map([...resolveCaps(lines, next)].map(([id, v]) => [id, v.amount]));
  const plan = income
    ? {
        ...planMonth({
          month: next,
          income: income.monthly,
          budgets,
          commitments: commits[1]!.byCategory,
          excluded,
          goals: asks[1] ?? 0,
        }),
        names: new Map(cats.map((c) => [c.id, c.name])),
        gaps: planVsUsual({ budgets, commitments: commits[1]!.byCategory, variable: closed.map((f) => f.variableByCategory), excluded }),
      }
    : null;

  const capacity =
    income && variable
      ? capacityByMonth({ income: income.monthly, variable: variable.monthly, commitments: commits.slice(1), excluded, goals: asks.slice(1) })
      : null;

  const projected: ProjectedMonth[] = [
    ...closed.map((f) => ({ month: f.month, realized: { income: f.income, spent: f.spent }, known: 0, estimated: null })),
    ...months.map((month, i) => {
      const isNow = i === 0;
      const c = commits[i]!;
      return {
        month,
        realized: isNow ? { income: now.income, spent: now.spent } : { income: 0, spent: 0 },
        known: c.recurring + c.installments,
        estimated:
          income && variable
            ? {
                income: isNow ? Math.max(0, income.monthly - now.income) : income.monthly,
                spent: isNow ? restOfMonth(variable.monthly, now.composition.other, today) : variable.monthly,
              }
            : null,
      };
    }),
  ];

  return {
    today,
    basis,
    income,
    variable,
    balance: {
      today: balanceToday,
      past: past.map((p) => ({ date: p.date, balance: Number(p.balance) })),
      points,
      lows,
      known: flow.events.map((e) => ({ date: e.date, amount: e.amount, label: e.label })),
      cut: balanceCut(scenario),
      fixedLow,
    },
    months: projected,
    commitments,
    freed: freedByMonth(commitPlans, months),
    goals: asks,
    capacity,
    plan,
  };
});

/** `key` is the normalized description (the same across months); `label`, one of its original spellings. */
export type DescriptionSpending = { month: YearMonth; categoryId: string | null; key: string; label: string; spent: number };

/** Spending by month, category and merchant (the normalized description), to explain a change. */
export const getSpendingDetail = cached(async (_key: CacheKey, from: YearMonth, to: YearMonth): Promise<DescriptionSpending[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const rows = await db
    .select({
      month: monthOf,
      categoryId: transactions.categoryId,
      key: transactions.normalizedDescription,
      label: sql<string>`min(${transactions.description})`,
      net: sql<string>`sum(${ownAmount})`,
    })
    .from(transactions)
    .where(spendingIn(monthRange(from).start, monthRange(to).end))
    .groupBy(monthOf, transactions.categoryId, transactions.normalizedDescription);
  return rows.map((r) => ({ month: r.month, categoryId: r.categoryId, key: r.key, label: r.label, spent: -Number(r.net) }));
});
