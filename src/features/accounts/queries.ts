import "server-only";
import { asc, count, eq } from "drizzle-orm";
import { cache } from "react";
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
export const listAccounts = cache(async (): Promise<AccountListItem[]> => {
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
