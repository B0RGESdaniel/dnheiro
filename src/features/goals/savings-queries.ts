import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { savingsGoals } from "@/db/schema";
import { currentNetWorthParts } from "@/features/net-worth/queries";
import { currentYearMonth } from "@/lib/dates";
import { allocation, savingsPace, type Allocation, type SavingsPace } from "./savings";

export type SavingsGoalItem = {
  id: string;
  name: string;
  targetAmount: number;
  targetMonth: string;
  savedAmount: number;
  savedUpdatedAt: Date;
  pace: SavingsPace;
};

/** Goals by target month, with their pace and how much of today's investments they claim. */
export async function listSavingsGoals(): Promise<{ goals: SavingsGoalItem[]; allocation: Allocation }> {
  const [rows, parts] = await Promise.all([
    db
      .select({
        id: savingsGoals.id,
        name: savingsGoals.name,
        targetAmount: savingsGoals.targetAmount,
        targetMonth: savingsGoals.targetMonth,
        savedAmount: savingsGoals.savedAmount,
        savedUpdatedAt: savingsGoals.savedUpdatedAt,
      })
      .from(savingsGoals)
      .orderBy(asc(savingsGoals.targetMonth), asc(savingsGoals.name)),
    currentNetWorthParts(),
  ]);
  const month = currentYearMonth();
  return {
    goals: rows.map((g) => ({ ...g, pace: savingsPace(g, month) })),
    allocation: allocation(
      parts.investments,
      rows.map((g) => g.savedAmount),
    ),
  };
}
