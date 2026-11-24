import "server-only";
import { asc, sum } from "drizzle-orm";
import { db } from "@/db";
import { investments, netWorthSnapshots, type Investment, type NetWorthSnapshot } from "@/db/schema";
import { listBalances, listCardOverviews } from "@/features/month/overview-queries";
import { cardDebtOf, type NetWorthParts } from "./net-worth";

export async function listInvestments(): Promise<Investment[]> {
  return db.select().from(investments).orderBy(asc(investments.name));
}

/** Net worth from what is stored right now (as of each account's last sync). */
export async function currentNetWorthParts(): Promise<NetWorthParts> {
  const [balances, cards, [invested]] = await Promise.all([
    listBalances(),
    listCardOverviews(),
    db.select({ total: sum(investments.balance) }).from(investments),
  ]);
  return {
    cash: balances.reduce((s, b) => s + b.balance, 0),
    // sum() over integers is bigint in Postgres and arrives as a string.
    investments: Number(invested?.total ?? 0),
    cardDebt: cardDebtOf(cards),
  };
}

export async function listSnapshots(): Promise<NetWorthSnapshot[]> {
  return db.select().from(netWorthSnapshots).orderBy(asc(netWorthSnapshots.date));
}
