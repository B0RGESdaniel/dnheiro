import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { accountSnapshots, accounts, investments, type Investment } from "@/db/schema";
import type { BalancePoint } from "./net-worth";

export const listInvestments = cached(async (_key: CacheKey): Promise<Investment[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return db.select().from(investments).orderBy(asc(investments.name));
});

export type InvestmentAccount = { id: string; name: string; color: string; institution: string; balance: number; updatedAt: Date | null };

/** Accounts treated as investments (brokerage cash): their balance counts in Investimentos. */
export const listInvestmentAccounts = cached(async (_key: CacheKey): Promise<InvestmentAccount[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      color: accounts.color,
      institution: accounts.institution,
      balance: accounts.balance,
      updatedAt: accounts.balanceUpdatedAt,
    })
    .from(accounts)
    .where(and(eq(accounts.countsAsInvestment, true), isNotNull(accounts.balance)))
    .orderBy(asc(accounts.name));
  return rows.map((r) => ({ ...r, balance: r.balance ?? 0 }));
});

/** Every account's recorded balances, oldest first, by account id. */
export const listAccountHistory = cached(async (_key: CacheKey): Promise<Map<string, BalancePoint[]>> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  const rows = await db
    .select({ accountId: accountSnapshots.accountId, date: accountSnapshots.date, balance: accountSnapshots.balance })
    .from(accountSnapshots)
    .orderBy(asc(accountSnapshots.date));
  const out = new Map<string, BalancePoint[]>();
  for (const { accountId, date, balance } of rows) {
    const list = out.get(accountId) ?? [];
    list.push({ date, balance });
    out.set(accountId, list);
  }
  return out;
});
