import "server-only";
import { and, asc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { db } from "@/db";
import { accounts, bills, transactions } from "@/db/schema";
import { billStatus } from "@/features/bills/status";
import { CACHE_LIFE, FINANCE, SETUP, requireOwner } from "@/lib/cache";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { nextOnDayOfMonth, type UnpaidBill } from "./overview";

export type AccountBalance = { id: string; name: string; color: string; balance: number; updatedAt: Date };

/**
 * Current balances of Open Finance checking accounts (manual ones have none), except the ones
 * treated as investments. Deduped per request and cached until a write (balances come from the sync).
 */
export const listBalances = cache(async (): Promise<AccountBalance[]> => balancesFor(await requireOwner()));

async function balancesFor(_owner: string): Promise<AccountBalance[]> {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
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
}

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

const isCard = eq(accounts.type, "credit");
/** What was paid of each bill: its payments are outflows. */
const paid = db
  .select({ billId: transactions.paymentForBillId, amount: sql<string>`-sum(${transactions.amount})`.as("paid_amount") })
  .from(transactions)
  .where(isNotNull(transactions.paymentForBillId))
  .groupBy(transactions.paymentForBillId)
  .as("paid");

/**
 * Deduped per request: the month page and the cash-flow projection both read it. One trip for
 * every card: the open bill per card (after its last close, a subquery) and the bills with what was paid.
 */
export const listCardOverviews = cache(async (): Promise<CardOverview[]> => cardOverviewsFor(await requireOwner(), todayInSaoPaulo()));

/** Cached until a write; today is part of the key, so the open bill rolls over at midnight. */
async function cardOverviewsFor(_owner: string, today: IsoDate): Promise<CardOverview[]> {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const [cards, openRows, billRows] = await Promise.all([
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        color: accounts.color,
        closingDay: accounts.closingDay,
        dueDay: accounts.dueDay,
        balance: accounts.balance,
      })
      .from(accounts)
      .where(isCard)
      .orderBy(asc(accounts.name)),
    db
      .select({
        accountId: transactions.accountId,
        total: sql<string>`coalesce(sum(${transactions.amount}), 0)`,
        pending: sql<number>`count(*) filter (where ${transactions.isPending})::int`,
        purchases: sql<number>`count(*) filter (where ${transactions.amount} < 0)::int`,
      })
      .from(transactions)
      .innerJoin(accounts, and(eq(accounts.id, transactions.accountId), isCard))
      .where(
        and(
          isNull(transactions.billId),
          ne(transactions.kind, "transfer"),
          sql`${transactions.date} > coalesce((select max(${bills.closeDate}) from ${bills} where ${bills.accountId} = ${transactions.accountId}), '-infinity'::date)`,
        ),
      )
      .groupBy(transactions.accountId),
    db
      .select({
        id: bills.id,
        accountId: bills.accountId,
        closeDate: bills.closeDate,
        dueDate: bills.dueDate,
        totalAmount: bills.totalAmount,
        paidAmount: sql<number>`coalesce(${paid.amount}, 0)`.mapWith(Number),
      })
      .from(bills)
      .innerJoin(accounts, and(eq(accounts.id, bills.accountId), isCard))
      .leftJoin(paid, eq(paid.billId, bills.id)),
  ]);
  const openOf = new Map(openRows.map((r) => [r.accountId, r]));

  return cards.map((card) => {
    const open = openOf.get(card.id);
    const unpaid = billRows
      .filter((b) => b.accountId === card.id)
      .filter((b) => {
        const status = billStatus(b, today);
        return status === "closed" || status === "partial";
      })
      .map((b) => ({ id: b.id, dueDate: b.dueDate, owed: b.totalAmount - b.paidAmount, overdue: b.dueDate < today }))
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
  });
}
