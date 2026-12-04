import "server-only";
import { and, asc, eq, gt, isNull, max, ne, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, bills, transactions } from "@/db/schema";
import { listBills } from "@/features/bills/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { nextOnDayOfMonth, type UnpaidBill } from "./overview";

export type AccountBalance = { id: string; name: string; color: string; balance: number; updatedAt: Date };

/**
 * Current balances of Open Finance checking accounts (manual ones have none), except the ones
 * treated as investments. Deduped per request.
 */
export const listBalances = cache(async (): Promise<AccountBalance[]> => {
  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      color: accounts.color,
      balance: accounts.balance,
      updatedAt: accounts.balanceUpdatedAt,
    })
    .from(accounts)
    .where(and(eq(accounts.type, "checking"), eq(accounts.source, "pluggy"), eq(accounts.countsAsInvestment, false)))
    .orderBy(asc(accounts.name));
  return rows.flatMap((r) => (r.balance !== null && r.updatedAt ? [{ ...r, balance: r.balance, updatedAt: r.updatedAt }] : []));
});

export type CardOverview = {
  id: string;
  name: string;
  color: string;
  closingDay: number | null;
  dueDay: number | null;
  /** What the bank says is owed, negative (future installments included); null before the first sync. */
  balance: number | null;
  /** Purchases after the last closed bill, not billed yet (positive cents). */
  openAmount: number;
  /** Purchases on the open bill. */
  purchaseCount: number;
  pendingCount: number;
  expectedClose: string | null;
  unpaid: UnpaidBill[];
};

/** Deduped per request: the month page and the cash-flow projection both read it. */
export const listCardOverviews = cache(async (): Promise<CardOverview[]> => {
  const today = todayInSaoPaulo();
  const cards = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      color: accounts.color,
      closingDay: accounts.closingDay,
      dueDay: accounts.dueDay,
      balance: accounts.balance,
    })
    .from(accounts)
    .where(eq(accounts.type, "credit"))
    .orderBy(asc(accounts.name));

  return Promise.all(
    cards.map(async (card) => {
      const [lastClose] = await db
        .select({ date: max(bills.closeDate) })
        .from(bills)
        .where(eq(bills.accountId, card.id));
      const [open] = await db
        .select({
          total: sql<string>`coalesce(sum(${transactions.amount}), 0)`,
          pending: sql<number>`count(*) filter (where ${transactions.isPending})::int`,
          purchases: sql<number>`count(*) filter (where ${transactions.amount} < 0)::int`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.accountId, card.id),
            isNull(transactions.billId),
            ne(transactions.kind, "transfer"),
            lastClose?.date ? gt(transactions.date, lastClose.date) : undefined,
          ),
        );

      const unpaid = (await listBills(card.id))
        .filter((b) => b.status === "closed" || b.status === "partial")
        .map((b) => ({
          id: b.id,
          dueDate: b.dueDate,
          owed: b.totalAmount - b.paidAmount,
          overdue: b.dueDate < today,
        }))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

      return {
        id: card.id,
        name: card.name,
        color: card.color,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        balance: card.balance,
        openAmount: -Number(open?.total ?? 0),
        purchaseCount: open?.purchases ?? 0,
        pendingCount: open?.pending ?? 0,
        expectedClose: card.closingDay ? nextOnDayOfMonth(today, card.closingDay) : null,
        unpaid,
      };
    }),
  );
});
