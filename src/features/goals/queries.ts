import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, FINANCE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { and, asc, eq, gt, inArray, isNull, notExists, sql } from "drizzle-orm";
import { db } from "@/db";
import { goalAllocations, goalSpending, goals, investmentMovements, investmentSnapshots, investments, transactions } from "@/db/schema";
import { ownAmount } from "@/features/splits/split-sql";
import { currentYearMonth, monthRange, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { goalHistory, goalPace, goalSaved, goalState, netDeposits, toWithdraw, type GoalPace, type GoalState, type ProgressMode } from "./goals";

export type GoalOption = { id: string; name: string; color: string };

export type GoalAllocationView = {
  id: string;
  investmentId: string;
  name: string;
  /** "aplicado 04/11/2026 · R$ 595,33", or null when Pluggy tells neither. */
  firstBuy: IsoDate | null;
  investedAmount: number | null;
  /** Null = the whole holding. */
  amount: number | null;
  /** What it puts in the goal: the holding's balance, or the part. */
  value: number;
};

export type GoalSpendingView = {
  transactionId: string;
  date: IsoDate;
  description: string;
  /** Positive cents, the owner's part. */
  amount: number;
  /** Still to withdraw from the goal's holdings; null when it lowered a part instead. */
  toWithdraw: number | null;
};

export type GoalView = {
  id: string;
  name: string;
  color: string;
  targetAmount: number;
  targetMonth: YearMonth | null;
  progressMode: ProgressMode;
  monthlyAmount: number | null;
  reactivateOnDip: boolean;
  state: GoalState;
  saved: number;
  /** Net deposits this month (buys − sells of its whole holdings, parts created this month). */
  savedThisMonth: number;
  toWithdraw: number;
  available: number;
  pace: GoalPace;
  allocations: GoalAllocationView[];
  spending: GoalSpendingView[];
  history: { month: YearMonth; saved: number }[];
};

export type GoalsOverview = {
  month: YearMonth;
  goals: GoalView[];
  /** Active goals only. */
  totals: { savedThisMonth: number; askedThisMonth: number; missingThisMonth: number; saved: number; target: number; missing: number };
};

/** Every goal with what it has, what it asks this month, its allocations, spending and history. */
export const getGoalsOverview = cached(async (_key: CacheKey): Promise<GoalsOverview> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const month = currentYearMonth();
  const { start, end } = monthRange(month);
  const [goalRows, allocRows, spendRows] = await Promise.all([
    db.select().from(goals).orderBy(sql`${goals.targetMonth} nulls last`, asc(goals.name)),
    db
      .select({
        id: goalAllocations.id,
        goalId: goalAllocations.goalId,
        investmentId: goalAllocations.investmentId,
        amount: goalAllocations.amount,
        createdAt: goalAllocations.createdAt,
        externalId: investments.externalId,
        name: investments.name,
        balance: investments.balance,
        investedAmount: investments.investedAmount,
      })
      .from(goalAllocations)
      .innerJoin(investments, eq(investments.id, goalAllocations.investmentId))
      .orderBy(asc(goalAllocations.createdAt)),
    db
      .select({
        transactionId: goalSpending.transactionId,
        goalId: goalSpending.goalId,
        withdrawn: goalSpending.withdrawn,
        reducedAmount: goalSpending.reducedAmount,
        date: transactions.date,
        description: transactions.description,
        own: sql<number>`${ownAmount}`.mapWith(Number),
      })
      .from(goalSpending)
      .innerJoin(transactions, eq(transactions.id, goalSpending.transactionId))
      .orderBy(asc(transactions.date)),
  ]);
  const wholeIds = allocRows.filter((a) => a.amount === null).map((a) => a.externalId);
  const allIds = [...new Set(allocRows.map((a) => a.externalId))];
  const [movements, snapshots] = await Promise.all([
    allIds.length === 0
      ? []
      : db
          .select({ investmentExternalId: investmentMovements.investmentExternalId, date: investmentMovements.date, type: investmentMovements.type, amount: investmentMovements.amount })
          .from(investmentMovements)
          .where(inArray(investmentMovements.investmentExternalId, allIds)),
    wholeIds.length === 0
      ? []
      : db
          .select({ investmentExternalId: investmentSnapshots.investmentExternalId, date: investmentSnapshots.date, balance: investmentSnapshots.balance })
          .from(investmentSnapshots)
          .where(inArray(investmentSnapshots.investmentExternalId, wholeIds)),
  ]);

  const balances = new Map(allocRows.map((a) => [a.investmentId, a.balance]));
  const firstBuy = new Map<string, IsoDate>();
  for (const m of movements) {
    if (m.type !== "BUY") continue;
    const seen = firstBuy.get(m.investmentExternalId);
    if (!seen || m.date < seen) firstBuy.set(m.investmentExternalId, m.date);
  }

  const views = goalRows.map((g): GoalView => {
    const allocs = allocRows.filter((a) => a.goalId === g.id);
    const whole = allocs.filter((a) => a.amount === null).map((a) => a.externalId);
    const goalOf = new Map(whole.map((id) => [id, g.id]));
    const saved = goalSaved(allocs, balances);
    const deposits = netDeposits(movements.filter((m) => m.date >= start && m.date < end), goalOf).get(g.id) ?? 0;
    const partsThisMonth = allocs.filter((a) => a.amount !== null && a.createdAt >= new Date(`${start}T03:00:00Z`)).reduce((s, a) => s + (a.amount ?? 0), 0);
    const savedThisMonth = deposits + partsThisMonth;
    const pace = goalPace(g, saved - savedThisMonth, month);

    const spending = spendRows.filter((s) => s.goalId === g.id);
    const owed = spending.filter((s) => s.reducedAmount === null);
    const sells = movements.filter((m) => m.type === "SELL" && whole.includes(m.investmentExternalId));
    const withdraw = toWithdraw(
      owed.map((s) => ({ transactionId: s.transactionId, date: s.date, amount: Math.max(0, -s.own), withdrawn: s.withdrawn })),
      sells,
    );

    return {
      id: g.id,
      name: g.name,
      color: g.color,
      targetAmount: g.targetAmount,
      targetMonth: g.targetMonth,
      progressMode: g.progressMode,
      monthlyAmount: g.monthlyAmount,
      reactivateOnDip: g.reactivateOnDip,
      state: goalState({ ...g, saved }),
      saved,
      savedThisMonth,
      toWithdraw: withdraw.total,
      available: saved - withdraw.total,
      pace,
      allocations: allocs.map((a) => ({
        id: a.id,
        investmentId: a.investmentId,
        name: a.name,
        firstBuy: firstBuy.get(a.externalId) ?? null,
        investedAmount: a.investedAmount,
        amount: a.amount,
        value: a.amount ?? a.balance,
      })),
      spending: spending.map((s) => ({
        transactionId: s.transactionId,
        date: s.date,
        description: s.description,
        amount: Math.max(0, -s.own),
        toWithdraw: s.reducedAmount === null ? (withdraw.byTransaction.get(s.transactionId) ?? 0) : null,
      })),
      history: goalHistory(
        {
          whole,
          movements: movements.filter((m) => whole.includes(m.investmentExternalId)),
          snapshots,
          parts: allocs.filter((a) => a.amount !== null).map((a) => ({ amount: a.amount ?? 0, since: todayInSaoPaulo(a.createdAt).slice(0, 7) })),
          saved,
        },
        month,
      ),
    };
  });

  const active = views.filter((g) => g.state === "active");
  const totals = {
    savedThisMonth: active.reduce((s, g) => s + Math.max(0, g.savedThisMonth), 0),
    askedThisMonth: active.reduce((s, g) => s + g.pace.ask, 0),
    missingThisMonth: active.reduce((s, g) => s + Math.max(0, g.pace.ask - Math.max(0, g.savedThisMonth)), 0),
    saved: active.reduce((s, g) => s + g.saved, 0),
    target: active.reduce((s, g) => s + g.targetAmount, 0),
    missing: active.reduce((s, g) => s + Math.max(0, g.targetAmount - g.saved), 0),
  };
  return { month, goals: views, totals };
});

export const listGoalOptions = cached(async (_key: CacheKey): Promise<GoalOption[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return db.select({ id: goals.id, name: goals.name, color: goals.color }).from(goals).where(isNull(goals.archivedAt)).orderBy(asc(goals.name));
});

export type HoldingOption = {
  id: string;
  name: string;
  balance: number;
  investedAmount: number | null;
  createdAt: Date;
  /** The goal that has it whole, if any. */
  wholeGoalId: string | null;
  /** What parts already take from it. */
  parts: number;
};

/** Holdings with money, and what goals already take from each: the choices in "alocar aplicação". */
export const listHoldingOptions = cached(async (_key: CacheKey): Promise<HoldingOption[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  const [rows, allocs] = await Promise.all([
    db
      .select({ id: investments.id, name: investments.name, balance: investments.balance, investedAmount: investments.investedAmount, createdAt: investments.createdAt })
      .from(investments)
      .where(gt(investments.balance, 0))
      .orderBy(asc(investments.name)),
    db.select({ investmentId: goalAllocations.investmentId, goalId: goalAllocations.goalId, amount: goalAllocations.amount }).from(goalAllocations),
  ]);
  return rows.map((r) => {
    const mine = allocs.filter((a) => a.investmentId === r.id);
    return {
      ...r,
      wholeGoalId: mine.find((a) => a.amount === null)?.goalId ?? null,
      parts: mine.reduce((s, a) => s + (a.amount ?? 0), 0),
    };
  });
});

export type NewHolding = { id: string; name: string; balance: number; investedAmount: number | null; firstSeen: Date };

/** Holdings that arrived with money and were never given a goal nor left without one. */
export const listNewHoldings = cached(async (_key: CacheKey): Promise<NewHolding[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({ id: investments.id, name: investments.name, balance: investments.balance, investedAmount: investments.investedAmount, firstSeen: investments.createdAt })
    .from(investments)
    .where(
      and(
        gt(investments.balance, 0),
        isNull(investments.goalReviewedAt),
        notExists(db.select({ one: sql`1` }).from(goalAllocations).where(eq(goalAllocations.investmentId, investments.id))),
      ),
    )
    .orderBy(asc(investments.createdAt));
});

/** Each holding's goals, as its subtitle in the holdings list: "Mochilão · inteira". */
export const listHoldingGoalLabels = cached(async (_key: CacheKey): Promise<Map<string, string>> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  const rows = await db
    .select({ investmentId: goalAllocations.investmentId, name: goals.name, amount: goalAllocations.amount })
    .from(goalAllocations)
    .innerJoin(goals, eq(goals.id, goalAllocations.goalId))
    .orderBy(asc(goals.name));
  const labels = new Map<string, string[]>();
  for (const r of rows) labels.set(r.investmentId, [...(labels.get(r.investmentId) ?? []), r.amount === null ? `${r.name} · inteira` : `${r.name} · parte`]);
  return new Map([...labels].map(([id, parts]) => [id, parts.join(", ")]));
});
