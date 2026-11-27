import "server-only";
import { and, asc, desc, eq, gt, isNotNull, not, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import {
  appSettings,
  investments,
  projects,
  reserveAllocations,
  reserveDismissals,
  reserveMilestones,
  reserves,
  transactions,
} from "@/db/schema";
import { ownAmount } from "@/features/debts/split-sql";
import { getMonthSummary } from "@/features/month/queries";
import { currentYearMonth, shiftYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import {
  allocatedValue,
  nextStep,
  reserveBalance,
  reserveGathered,
  reserveMonthlyRate,
  savingsPace,
  undecidedInvestments,
  type SavingsPace,
} from "./reserve";

export type ReserveKind = "emergency" | "goal";
export type ReserveOption = { id: string; name: string; color: string; kind: ReserveKind };

export type LinkedInvestment = {
  id: string;
  name: string;
  balance: number;
  investedAmount: number | null;
  rate: number | null;
  rateType: string | null;
  /** When the first sync saw it: about the deposit date (Pluggy gives no purchase date). */
  firstSeen: IsoDate;
};

export type InvestmentAllocation = { reserveId: string; shareBp: number };

export type InvestmentChoice = LinkedInvestment & {
  type: string;
  allocations: InvestmentAllocation[];
  /** Marked "not for any reserve". */
  dismissed: boolean;
};

export type ReserveMilestone = { id: string; amount: number; reachedOn: IsoDate | null };

export type ReserveListItem = ReserveOption & {
  targetAmount: number;
  /** null = no deadline. */
  targetMonth: YearMonth | null;
  /** Kept by hand, outside the allocated investments. */
  savedManual: number;
  savedUpdatedAt: Date | null;
  archived: boolean;
  project: { id: string; name: string; color: string } | null;
  /** Each allocated investment with the value of the reserve's share. */
  allocated: (LinkedInvestment & { shareBp: number; value: number })[];
  /** Allocated values + savedManual. */
  balance: number;
  /** What the linked project already spent (net outflow of its transactions). */
  spent: number;
  /** balance + spent: what counts toward the target. */
  gathered: number;
  milestones: ReserveMilestone[];
  /** The next milestone not reached, else the target. */
  nextStep: number;
  /** Expected monthly yield from the allocated assets' rates (0 when unknown). */
  monthlyRate: number;
  pace: SavingsPace;
};

/** The latest CDI stored by the sync (annualized), or null before the first one. */
export const getCdi = cache(async (): Promise<{ annual: number; date: IsoDate } | null> => {
  const [row] = await db.select({ bp: appSettings.cdiAnnualBp, date: appSettings.cdiDate }).from(appSettings);
  return row?.bp != null && row.date ? { annual: row.bp / 10000, date: row.date } : null;
});

/** Investments holding money, newest first, each with its allocations. */
const activeInvestments = cache(async (): Promise<InvestmentChoice[]> => {
  const [rows, allocations, dismissed] = await Promise.all([
    db
      .select({
        id: investments.id,
        name: investments.name,
        type: investments.type,
        balance: investments.balance,
        investedAmount: investments.investedAmount,
        rate: investments.rate,
        rateType: investments.rateType,
        createdAt: investments.createdAt,
      })
      .from(investments)
      .where(gt(investments.balance, 0))
      .orderBy(desc(investments.createdAt), asc(investments.name)),
    db
      .select({ investmentId: reserveAllocations.investmentId, reserveId: reserveAllocations.reserveId, shareBp: reserveAllocations.shareBp })
      .from(reserveAllocations)
      .orderBy(asc(reserveAllocations.createdAt)),
    db.select({ investmentId: reserveDismissals.investmentId }).from(reserveDismissals),
  ]);
  const dismissedIds = new Set(dismissed.map((d) => d.investmentId));
  return rows.map(({ createdAt, ...r }) => ({
    ...r,
    firstSeen: todayInSaoPaulo(createdAt),
    allocations: allocations.filter((a) => a.investmentId === r.id).map(({ reserveId, shareBp }) => ({ reserveId, shareBp })),
    dismissed: dismissedIds.has(r.id),
  }));
});

const toLinked = ({ id, name, balance, investedAmount, rate, rateType, firstSeen }: LinkedInvestment): LinkedInvestment => ({
  id,
  name,
  balance,
  investedAmount,
  rate,
  rateType,
  firstSeen,
});

/** Every investment holding money and where it is allocated. */
export async function listInvestmentChoices(): Promise<InvestmentChoice[]> {
  return activeInvestments();
}

/** Active reserves, for pickers. */
export const listReserveOptions = cache(async (): Promise<ReserveOption[]> =>
  db
    .select({ id: reserves.id, name: reserves.name, color: reserves.color, kind: reserves.kind })
    .from(reserves)
    // The default fund (no target) belongs to the new fund model; this page predates it.
    .where(and(not(reserves.archived), isNotNull(reserves.targetAmount)))
    .orderBy(asc(reserves.kind), asc(reserves.name)),
);

/** Fixed income with money and no decision yet, for the Inbox (nothing to ask without a reserve). */
export async function listUndecidedInvestments(): Promise<{ investments: LinkedInvestment[]; reserves: ReserveOption[] }> {
  const active = await activeInvestments();
  const decided = new Set(active.filter((i) => i.allocations.length > 0 || i.dismissed).map((i) => i.id));
  const pending = undecidedInvestments(active, decided);
  if (pending.length === 0) return { investments: [], reserves: [] };
  const options = await listReserveOptions();
  if (options.length === 0) return { investments: [], reserves: [] };
  return { investments: pending.map(toLinked), reserves: options };
}

/** Every reserve with what is in it and the pace to its target; active first. */
export const listReserves = cache(async (): Promise<ReserveListItem[]> => {
  const [rows, milestones, projectNets, active, cdi] = await Promise.all([
    db
      .select({
        id: reserves.id,
        name: reserves.name,
        color: reserves.color,
        kind: reserves.kind,
        targetAmount: reserves.targetAmount,
        targetMonth: reserves.targetMonth,
        savedManual: reserves.savedManual,
        savedUpdatedAt: reserves.savedUpdatedAt,
        archived: reserves.archived,
        projectId: projects.id,
        projectName: projects.name,
        projectColor: projects.color,
      })
      .from(reserves)
      .leftJoin(projects, eq(projects.id, reserves.projectId))
      .where(isNotNull(reserves.targetAmount))
      .orderBy(asc(reserves.archived), asc(reserves.kind), asc(reserves.targetMonth), asc(reserves.name)),
    db
      .select({ id: reserveMilestones.id, reserveId: reserveMilestones.reserveId, amount: reserveMilestones.amount, reachedOn: reserveMilestones.reachedOn })
      .from(reserveMilestones)
      .orderBy(asc(reserveMilestones.amount)),
    // My part of each project's money; transfers don't count, as everywhere else.
    db
      .select({ projectId: sql<string>`${transactions.projectId}`, net: sql<string>`coalesce(sum(${ownAmount}), 0)` })
      .from(transactions)
      .where(and(isNotNull(transactions.projectId), not(transactions.isTransfer)))
      .groupBy(transactions.projectId),
    activeInvestments(),
    getCdi(),
  ]);
  const current = currentYearMonth();
  const netByProject = new Map(projectNets.map((r) => [r.projectId, Number(r.net)]));

  return rows.map(({ projectId, projectName, projectColor, targetAmount, ...rest }) => {
    const r = { ...rest, targetAmount: targetAmount ?? 0 };
    const allocated = active.flatMap((inv) =>
      inv.allocations
        .filter((a) => a.reserveId === r.id)
        .map((a) => ({ ...toLinked(inv), shareBp: a.shareBp, value: allocatedValue(inv.balance, a.shareBp) })),
    );
    const balance = reserveBalance(r.savedManual, allocated.map(({ balance, shareBp }) => ({ balance, shareBp })));
    const { spent, gathered } = reserveGathered(balance, projectId ? (netByProject.get(projectId) ?? 0) : 0);
    const monthlyRate = reserveMonthlyRate(allocated, r.savedManual, cdi?.annual ?? null);
    const own = milestones.filter((m) => m.reserveId === r.id).map(({ id, amount, reachedOn }) => ({ id, amount, reachedOn }));
    return {
      ...r,
      project: projectId && projectName && projectColor ? { id: projectId, name: projectName, color: projectColor } : null,
      allocated,
      balance,
      spent,
      gathered,
      milestones: own,
      nextStep: nextStep(own, r.targetAmount),
      monthlyRate,
      pace: savingsPace({ targetAmount: r.targetAmount, targetMonth: r.targetMonth, balance, spent }, current, monthlyRate),
    };
  });
});

/** Months averaged for the emergency reserve's coverage. */
const COVERAGE_MONTHS = 3;

/** Average monthly spending over the last complete months (my part, transfers out), as a positive amount. */
export async function averageMonthlyExpense(): Promise<{ amount: number; months: YearMonth[] }> {
  const current = currentYearMonth();
  const months = Array.from({ length: COVERAGE_MONTHS }, (_, i) => shiftYearMonth(current, -(i + 1)));
  const summaries = await Promise.all(months.map((m) => getMonthSummary(m)));
  const total = summaries.reduce((sum, s) => sum - s.expense, 0);
  return { amount: Math.round(total / COVERAGE_MONTHS), months };
}
