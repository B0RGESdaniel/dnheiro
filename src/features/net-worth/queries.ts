import "server-only";
import { and, asc, eq, isNotNull, sum } from "drizzle-orm";
import { db } from "@/db";
import { accountSnapshots, accounts, investments, type Investment } from "@/db/schema";
import { listBalances, listCardOverviews } from "@/features/accounts/overview-queries";
import { cardDebtOf, type BalancePoint, type NetWorthParts } from "./net-worth";

export async function listInvestments(): Promise<Investment[]> {
  return db.select().from(investments).orderBy(asc(investments.name));
}

export type InvestmentAccount = { id: string; name: string; color: string; institution: string; balance: number; updatedAt: Date | null };

/** Accounts treated as investments (brokerage cash): their balance counts in Investimentos. */
export async function listInvestmentAccounts(): Promise<InvestmentAccount[]> {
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
}

/** Net worth from what is stored right now (as of each account's last sync). */
export async function currentNetWorthParts(): Promise<NetWorthParts> {
  const [balances, cards, brokerage, [invested]] = await Promise.all([
    listBalances(),
    listCardOverviews(),
    listInvestmentAccounts(),
    db.select({ total: sum(investments.balance) }).from(investments),
  ]);
  return {
    cash: balances.reduce((s, b) => s + b.balance, 0),
    // sum() over integers is bigint in Postgres and arrives as a string.
    investments: Number(invested?.total ?? 0) + brokerage.reduce((s, a) => s + a.balance, 0),
    cardDebt: cardDebtOf(cards),
  };
}

/** Every account's recorded balances, oldest first, by account id. */
export async function listAccountHistory(): Promise<Map<string, BalancePoint[]>> {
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
}
