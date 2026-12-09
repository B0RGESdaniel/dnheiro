import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, FINANCE, SETUP, cached, type CacheKey } from "@/lib/cache";
import { and, asc, count, desc, eq, gt, gte, isNull, lt, lte, max, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, bills, transactions } from "@/db/schema";
import { todayInSaoPaulo } from "@/lib/dates";
import { billStatus, paymentWindow, type BillStatus } from "./status";

export type BillListItem = {
  id: string;
  closeDate: string;
  dueDate: string;
  totalAmount: number;
  transactionCount: number;
  paidAmount: number;
  status: BillStatus;
  payments: { id: string; date: string; description: string; amount: number; accountName: string }[];
};

export const listBills = cached(async (_key: CacheKey, cardId: string): Promise<BillListItem[]> => {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const items = db
    .select({ billId: transactions.billId, n: count().as("item_n") })
    .from(transactions)
    .groupBy(transactions.billId)
    .as("items");

  const [billRows, paymentRows] = await Promise.all([
    db
      .select({
        id: bills.id,
        closeDate: bills.closeDate,
        dueDate: bills.dueDate,
        totalAmount: bills.totalAmount,
        transactionCount: sql<number>`coalesce(${items.n}, 0)::int`,
      })
      .from(bills)
      .leftJoin(items, eq(items.billId, bills.id))
      .where(eq(bills.accountId, cardId))
      .orderBy(desc(bills.dueDate)),
    db
      .select({
        id: transactions.id,
        billId: transactions.paymentForBillId,
        date: transactions.date,
        description: transactions.description,
        amount: transactions.amount,
        accountName: accounts.name,
      })
      .from(transactions)
      .innerJoin(bills, eq(bills.id, transactions.paymentForBillId))
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(eq(bills.accountId, cardId))
      .orderBy(asc(transactions.date)),
  ]);

  const today = todayInSaoPaulo();
  return billRows.map((bill) => {
    const payments = paymentRows
      .filter((p) => p.billId === bill.id)
      .map(({ id, date, description, amount, accountName }) => ({ id, date, description, amount, accountName }));
    const paidAmount = -payments.reduce((sum, p) => sum + p.amount, 0);
    return { ...bill, payments, paidAmount, status: billStatus({ ...bill, paidAmount }, today) };
  });
});

export type PaymentCandidate = {
  id: string;
  date: string;
  description: string;
  amount: number;
  accountName: string;
  exactAmount: boolean;
};

/**
 * Checking-account outflows that could be this bill's payment: in the payment window,
 * not linked to any bill yet. Exact-amount matches first.
 */
export async function listPaymentCandidates(billId: string): Promise<PaymentCandidate[]> {
  const [bill] = await db.select().from(bills).where(eq(bills.id, billId));
  if (!bill) return [];
  const window = paymentWindow(bill);
  const checking = alias(accounts, "checking");

  const rows = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      accountName: checking.name,
    })
    .from(transactions)
    .innerJoin(checking, eq(checking.id, transactions.accountId))
    .where(
      and(
        eq(checking.type, "checking"),
        lt(transactions.amount, 0),
        isNull(transactions.paymentForBillId),
        gte(transactions.date, window.from),
        lte(transactions.date, window.to),
      ),
    )
    .orderBy(asc(transactions.date));

  return rows
    .map((r) => ({ ...r, exactAmount: -r.amount === bill.totalAmount }))
    .sort((a, b) => Number(b.exactAmount) - Number(a.exactAmount));
}

export type BillItem = {
  id: string;
  date: string;
  description: string;
  amount: number;
  installmentNumber: number | null;
  installmentTotal: number | null;
  isPending: boolean;
};

/** The open bill's items: the card's transactions after its last closed bill, not billed yet, newest first. */
export async function listOpenBillItems(cardId: string): Promise<BillItem[]> {
  const [lastClose] = await db.select({ date: max(bills.closeDate) }).from(bills).where(eq(bills.accountId, cardId));
  return db
    .select({
      id: transactions.id,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      installmentNumber: transactions.installmentNumber,
      installmentTotal: transactions.installmentTotal,
      isPending: transactions.isPending,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, cardId),
        isNull(transactions.billId),
        ne(transactions.kind, "transfer"),
        lastClose?.date ? gt(transactions.date, lastClose.date) : undefined,
      ),
    )
    .orderBy(desc(transactions.date), desc(transactions.amount));
}

/** A closed bill's items, newest first. */
export async function listBillItems(billId: string): Promise<BillItem[]> {
  return db
    .select({
      id: transactions.id,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      installmentNumber: transactions.installmentNumber,
      installmentTotal: transactions.installmentTotal,
      isPending: transactions.isPending,
    })
    .from(transactions)
    .where(and(eq(transactions.billId, billId), ne(transactions.kind, "transfer")))
    .orderBy(desc(transactions.date), desc(transactions.amount));
}
