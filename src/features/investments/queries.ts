import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { investmentMovements, investmentSnapshots } from "@/db/schema";
import type { DayTotal, Movement } from "./investments";

export const listMovements = cached(async (_key: CacheKey): Promise<Movement[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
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
});

/** Total balance of every holding on each recorded day. */
export const listDayTotals = cached(async (_key: CacheKey): Promise<DayTotal[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  const rows = await db
    .select({ date: investmentSnapshots.date, balance: sql<string>`sum(${investmentSnapshots.balance})` })
    .from(investmentSnapshots)
    .groupBy(investmentSnapshots.date)
    .orderBy(asc(investmentSnapshots.date));
  // sum() over integers arrives as a string.
  return rows.map((r) => ({ date: r.date, balance: Number(r.balance) }));
});

/** One holding's recorded balances, oldest first. */
export const listHoldingSnapshots = cached(async (_key: CacheKey, externalId: string): Promise<{ date: string; balance: number }[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({ date: investmentSnapshots.date, balance: investmentSnapshots.balance })
    .from(investmentSnapshots)
    .where(eq(investmentSnapshots.investmentExternalId, externalId))
    .orderBy(asc(investmentSnapshots.date));
});
