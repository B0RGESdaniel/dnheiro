import "server-only";
import { and, asc, count, desc, eq, gt, isNotNull, not, sql } from "drizzle-orm";
import { cache } from "react";
import type { Direction } from "@/features/recurring/schedule";
import type { MatchType } from "@/features/rules/engine";
import { currentYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { db } from "@/db";
import { investmentProjects, investments, projectItems, projects, transactions } from "@/db/schema";
import { potBalance, potGathered, savingsPace, undecidedInvestments, type SavingsPace } from "./pot";
import { emptySummary, summarizeProjects, type ProjectMonthRow, type ProjectSummary } from "./summary";
import { ownAmount } from "@/features/debts/split-sql";

export type ProjectOption = { id: string; name: string; color: string };

/** The Inbox rule, when set. */
export type ProjectRuleView = { matchType: MatchType; pattern: string; direction: Direction | null; since: IsoDate };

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

export type InvestmentChoice = LinkedInvestment & {
  /** null with decided = "not for any project". */
  projectId: string | null;
  decided: boolean;
};

export type ProjectPot = {
  targetAmount: number;
  /** null = no deadline. */
  targetMonth: YearMonth | null;
  /** Kept by hand, outside linked investments. */
  savedManual: number;
  savedUpdatedAt: Date | null;
  linked: LinkedInvestment[];
  /** Linked balances + savedManual. */
  balance: number;
  /** What the project already spent (net outflow of its transactions). */
  spent: number;
  /** balance + spent: what counts toward the target. */
  gathered: number;
  pace: SavingsPace;
};

export type ProjectItem = {
  id: string;
  name: string;
  /** The estimate (positive cents). */
  amount: number;
  month: YearMonth | null;
  /** The transaction that paid it, when linked. */
  paid: { id: string; date: IsoDate; amount: number; description: string } | null;
};

/** A project's transaction, to link an item to. */
export type ProjectTransaction = { id: string; date: IsoDate; amount: number; description: string };

export type ProjectListItem = ProjectOption & {
  archived: boolean;
  rule: ProjectRuleView | null;
  summary: ProjectSummary;
  /** Null when the project gathers nothing. */
  pot: ProjectPot | null;
  items: ProjectItem[];
  /** Outflows, newest first, for linking items. */
  outflows: ProjectTransaction[];
};

const investmentColumns = {
  id: investments.id,
  name: investments.name,
  type: investments.type,
  balance: investments.balance,
  investedAmount: investments.investedAmount,
  rate: investments.rate,
  rateType: investments.rateType,
  createdAt: investments.createdAt,
  projectId: investmentProjects.projectId,
  linkedAt: investmentProjects.createdAt,
};

/** Investments holding money, each with the project it belongs to (if decided). Newest first. */
const activeInvestments = cache(async () => {
  const rows = await db
    .select(investmentColumns)
    .from(investments)
    .leftJoin(investmentProjects, eq(investmentProjects.investmentId, investments.id))
    .where(gt(investments.balance, 0))
    .orderBy(desc(investments.createdAt), asc(investments.name));
  return rows.map(({ createdAt, linkedAt, ...r }) => ({ ...r, firstSeen: todayInSaoPaulo(createdAt), decided: linkedAt !== null }));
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

/** Every investment holding money and the project it was assigned to. */
export async function listInvestmentChoices(): Promise<InvestmentChoice[]> {
  return (await activeInvestments()).map((i) => ({ ...toLinked(i), projectId: i.projectId, decided: i.decided }));
}

/** Fixed income with money and no decision yet, for the Inbox (nothing to ask without a project with a pot). */
export async function listUndecidedInvestments(): Promise<{ investments: LinkedInvestment[]; projects: ProjectOption[] }> {
  const active = await activeInvestments();
  const pending = undecidedInvestments(active, new Set(active.filter((i) => i.decided).map((i) => i.id)));
  if (pending.length === 0) return { investments: [], projects: [] };
  const pots = await db
    .select({ id: projects.id, name: projects.name, color: projects.color })
    .from(projects)
    .where(and(not(projects.archived), isNotNull(projects.targetAmount)))
    .orderBy(asc(projects.targetMonth), asc(projects.name));
  if (pots.length === 0) return { investments: [], projects: [] };
  return { investments: pending.map(toLinked), projects: pots };
}

/** Items of every project with what paid them. */
export const listProjectItems = cache(async () =>
  db
    .select({
      id: projectItems.id,
      projectId: projectItems.projectId,
      name: projectItems.name,
      amount: projectItems.amount,
      month: projectItems.month,
      transactionId: transactions.id,
      date: transactions.date,
      paidAmount: transactions.amount,
      description: transactions.description,
    })
    .from(projectItems)
    .leftJoin(transactions, eq(transactions.id, projectItems.transactionId))
    .orderBy(asc(projectItems.month), asc(projectItems.createdAt)),
);

/** Active projects, for pickers and filters. */
export const listProjectOptions = cache(async (): Promise<ProjectOption[]> =>
  db
    .select({ id: projects.id, name: projects.name, color: projects.color })
    .from(projects)
    .where(not(projects.archived))
    .orderBy(asc(projects.name)),
);

/** Every project with its totals; transfers don't count, as everywhere else. */
export async function listProjects(): Promise<ProjectListItem[]> {
  const month = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;
  const [rows, monthly] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        color: projects.color,
        archived: projects.archived,
        matchType: projects.matchType,
        pattern: projects.pattern,
        direction: projects.matchDirection,
        since: projects.matchSince,
        targetAmount: projects.targetAmount,
        targetMonth: projects.targetMonth,
        savedManual: projects.savedManual,
        savedUpdatedAt: projects.savedUpdatedAt,
      })
      .from(projects)
      .orderBy(asc(projects.archived), asc(projects.name)),
    db
      .select({
        projectId: sql<string>`${transactions.projectId}`,
        month,
        income: sql<number>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} > 0), 0)::bigint`,
        expense: sql<number>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0), 0)::bigint`,
        count: count(),
      })
      .from(transactions)
      .where(and(isNotNull(transactions.projectId), not(transactions.isTransfer)))
      .groupBy(transactions.projectId, month),
  ]);
  const [active, items, outflows] = await Promise.all([
    activeInvestments(),
    listProjectItems(),
    db
      .select({
        projectId: sql<string>`${transactions.projectId}`,
        id: transactions.id,
        date: transactions.date,
        // My part of a split: the project counts what it cost me.
        amount: sql<number>`${ownAmount}`.mapWith(Number),
        description: transactions.description,
      })
      .from(transactions)
      .where(and(isNotNull(transactions.projectId), not(transactions.isTransfer), sql`${transactions.amount} < 0`))
      .orderBy(desc(transactions.date)),
  ]);
  const current = currentYearMonth();

  const summaries = summarizeProjects(
    monthly.map((r): ProjectMonthRow => ({ ...r, income: Number(r.income), expense: Number(r.expense) })),
  );
  return rows.map(({ matchType, pattern, direction, since, targetAmount, targetMonth, savedManual, savedUpdatedAt, ...p }) => {
    const summary = summaries.get(p.id) ?? emptySummary();
    let pot: ProjectPot | null = null;
    if (targetAmount !== null) {
      const linked = active.filter((i) => i.projectId === p.id).map(toLinked);
      const balance = potBalance(savedManual, linked.map((i) => i.balance));
      const { spent, gathered } = potGathered(balance, summary.net);
      pot = {
        targetAmount,
        targetMonth,
        savedManual,
        savedUpdatedAt,
        linked,
        balance,
        spent,
        gathered,
        pace: savingsPace({ targetAmount, targetMonth, savedAmount: gathered }, current),
      };
    }
    return {
      ...p,
      rule: matchType && pattern && since ? { matchType, pattern, direction, since } : null,
      summary,
      pot,
      items: items
        .filter((i) => i.projectId === p.id)
        .map(({ id, name, amount, month, transactionId, date, paidAmount, description }) => ({
          id,
          name,
          amount,
          month,
          paid:
            transactionId && date && paidAmount !== null && description !== null
              ? { id: transactionId, date, amount: -paidAmount, description }
              : null,
        })),
      outflows: outflows
        .filter((t) => t.projectId === p.id)
        .map(({ id, date, amount, description }) => ({ id, date, amount, description })),
    };
  });
}
