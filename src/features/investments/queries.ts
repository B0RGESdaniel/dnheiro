import "server-only";
import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { investmentMovements, investmentSnapshots } from "@/db/schema";
import type { DayTotal, Movement } from "./investments";

export async function listMovements(): Promise<Movement[]> {
  return db
    .select({
      investmentExternalId: investmentMovements.investmentExternalId,
      date: investmentMovements.date,
      type: investmentMovements.type,
      movementType: investmentMovements.movementType,
      amount: investmentMovements.amount,
    })
    .from(investmentMovements)
    .orderBy(asc(investmentMovements.date));
}

/** Total balance of every holding on each recorded day. */
export async function listDayTotals(): Promise<DayTotal[]> {
  const rows = await db
    .select({ date: investmentSnapshots.date, balance: sql<string>`sum(${investmentSnapshots.balance})` })
    .from(investmentSnapshots)
    .groupBy(investmentSnapshots.date)
    .orderBy(asc(investmentSnapshots.date));
  // sum() over integers arrives as a string.
  return rows.map((r) => ({ date: r.date, balance: Number(r.balance) }));
}
