import "server-only";
import { asc, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { investmentGoals, investments, savingsGoals } from "@/db/schema";
import { currentNetWorthParts } from "@/features/net-worth/queries";
import { currentYearMonth, todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { allocation, goalSaved, savingsPace, undecidedInvestments, type Allocation, type SavingsPace } from "./savings";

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

export type SavingsGoalItem = {
  id: string;
  name: string;
  targetAmount: number;
  /** null = no deadline. */
  targetMonth: string | null;
  /** Linked balances + manualAmount. */
  savedAmount: number;
  /** Kept by hand, outside linked investments. */
  manualAmount: number;
  savedUpdatedAt: Date;
  linked: LinkedInvestment[];
  pace: SavingsPace;
};

export type InvestmentChoice = LinkedInvestment & {
  /** null with decided = "not for any goal". */
  goalId: string | null;
  decided: boolean;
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
  goalId: investmentGoals.savingsGoalId,
  linkedAt: investmentGoals.createdAt,
};

/** Investments holding money, each with the goal it belongs to (if decided). Newest first. */
async function activeInvestments() {
  const rows = await db
    .select(investmentColumns)
    .from(investments)
    .leftJoin(investmentGoals, eq(investmentGoals.investmentId, investments.id))
    .where(gt(investments.balance, 0))
    .orderBy(desc(investments.createdAt), asc(investments.name));
  return rows.map(({ createdAt, linkedAt, ...r }) => ({
    ...r,
    firstSeen: todayInSaoPaulo(createdAt),
    decided: linkedAt !== null,
  }));
}

const toLinked = ({ id, name, balance, investedAmount, rate, rateType, firstSeen }: LinkedInvestment): LinkedInvestment => ({
  id,
  name,
  balance,
  investedAmount,
  rate,
  rateType,
  firstSeen,
});

/** Goals by target month, with their pace and how much of today's investments they claim. */
export async function listSavingsGoals(): Promise<{
  goals: SavingsGoalItem[];
  allocation: Allocation;
  investments: InvestmentChoice[];
}> {
  const [rows, parts, active] = await Promise.all([
    db
      .select({
        id: savingsGoals.id,
        name: savingsGoals.name,
        targetAmount: savingsGoals.targetAmount,
        targetMonth: savingsGoals.targetMonth,
        manualAmount: savingsGoals.savedAmount,
        savedUpdatedAt: savingsGoals.savedUpdatedAt,
      })
      .from(savingsGoals)
      .orderBy(asc(savingsGoals.targetMonth), asc(savingsGoals.name)),
    currentNetWorthParts(),
    activeInvestments(),
  ]);
  const month = currentYearMonth();
  const goals = rows.map((g) => {
    const linked = active.filter((i) => i.goalId === g.id).map(toLinked);
    const savedAmount = goalSaved(
      g.manualAmount,
      linked.map((i) => i.balance),
    );
    return { ...g, savedAmount, linked, pace: savingsPace({ ...g, savedAmount }, month) };
  });
  return {
    goals,
    allocation: allocation(
      parts.investments,
      goals.map((g) => g.savedAmount),
    ),
    investments: active.map((i) => ({ ...toLinked(i), goalId: i.goalId, decided: i.decided })),
  };
}

/** Fixed income with money and no goal decision yet, for the Inbox (nothing to ask without goals). */
export async function listUndecidedInvestments(): Promise<{
  investments: LinkedInvestment[];
  goals: { id: string; name: string }[];
}> {
  const active = await activeInvestments();
  const pending = undecidedInvestments(active, new Set(active.filter((i) => i.decided).map((i) => i.id)));
  if (pending.length === 0) return { investments: [], goals: [] };
  const goals = await db
    .select({ id: savingsGoals.id, name: savingsGoals.name })
    .from(savingsGoals)
    .orderBy(asc(savingsGoals.targetMonth), asc(savingsGoals.name));
  if (goals.length === 0) return { investments: [], goals: [] };
  return { investments: pending.map(toLinked), goals };
}
