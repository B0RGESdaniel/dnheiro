import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, FINANCE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { asc, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, transactions } from "@/db/schema";
import type { AccountType } from "./schema";

export type AccountListItem = {
  id: string;
  name: string;
  type: AccountType;
  institution: string;
  color: string;
  closingDay: number | null;
  dueDay: number | null;
  source: "pluggy" | "manual";
  providerUpdatedAt: Date | null;
  transactionCount: number;
};

// Deduped per request: the page renders contas and cartões from the same query.
export const listAccounts = cached(async (_key: CacheKey): Promise<AccountListItem[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      institution: accounts.institution,
      color: accounts.color,
      closingDay: accounts.closingDay,
      dueDay: accounts.dueDay,
      source: accounts.source,
      providerUpdatedAt: accounts.providerUpdatedAt,
      transactionCount: count(transactions.id),
    })
    .from(accounts)
    .leftJoin(transactions, eq(transactions.accountId, accounts.id))
    .groupBy(accounts.id)
    .orderBy(asc(accounts.institution), asc(accounts.name));
});

export type AccountOverview = {
  id: string;
  name: string;
  type: AccountType;
  institution: string;
  color: string;
  balance: number | null;
  balanceUpdatedAt: Date | null;
  countsAsInvestment: boolean;
};

/** Every account with its stored balance, for Contas. */
export const listAccountOverviews = cached(async (_key: CacheKey): Promise<AccountOverview[]> => {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      institution: accounts.institution,
      color: accounts.color,
      balance: accounts.balance,
      balanceUpdatedAt: accounts.balanceUpdatedAt,
      countsAsInvestment: accounts.countsAsInvestment,
    })
    .from(accounts)
    .orderBy(asc(accounts.name));
});

export type RecentTransaction = { id: string; date: string; description: string; amount: number };

/** The account's latest transactions, newest first. */
export const listRecentTransactions = cached(async (_key: CacheKey, accountId: string, limit: number = 5): Promise<RecentTransaction[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  return db
    .select({ id: transactions.id, date: transactions.date, description: transactions.description, amount: transactions.amount })
    .from(transactions)
    .where(eq(transactions.accountId, accountId))
    .orderBy(desc(transactions.date), desc(transactions.createdAt))
    .limit(limit);
});
