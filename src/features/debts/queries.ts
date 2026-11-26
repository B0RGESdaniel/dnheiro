import "server-only";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, debtPayments, debts, transactions } from "@/db/schema";
import type { MatchType } from "@/features/rules/engine";
import type { IsoDate } from "@/lib/dates";
import { debtBalance, debtStatus, type DebtDirection, type DebtStatus } from "./debts";

export type DebtPaymentItem = {
  id: string;
  amount: number;
  date: IsoDate;
  /** Null for payments registered by hand. */
  transaction: { id: string; description: string; accountName: string; accountColor: string } | null;
};

export type DebtListItem = {
  id: string;
  direction: DebtDirection;
  name: string;
  amount: number;
  matchType: MatchType | null;
  pattern: string | null;
  dueDate: IsoDate | null;
  startDate: IsoDate;
  closedAt: IsoDate | null;
  /** Created by "Dividir" on an expense: its payments are settlements. */
  split: boolean;
  paid: number;
  remaining: number;
  status: DebtStatus;
  /** Oldest first. */
  payments: DebtPaymentItem[];
};

/** Every debt with its payments; balance and status derived. Deduped per request. */
export const listDebts = cache(async (): Promise<DebtListItem[]> => {
  const rows = await db.select().from(debts).orderBy(asc(debts.dueDate), desc(debts.createdAt));
  if (rows.length === 0) return [];
  const payments = await db
    .select({
      id: debtPayments.id,
      debtId: debtPayments.debtId,
      amount: debtPayments.amount,
      date: debtPayments.date,
      transactionId: debtPayments.transactionId,
      description: transactions.description,
      accountName: accounts.name,
      accountColor: accounts.color,
    })
    .from(debtPayments)
    .leftJoin(transactions, eq(transactions.id, debtPayments.transactionId))
    .leftJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(inArray(debtPayments.debtId, rows.map((r) => r.id)))
    .orderBy(asc(debtPayments.date), asc(debtPayments.createdAt));

  return rows.map((d) => {
    const own = payments
      .filter((p) => p.debtId === d.id)
      .map(
        ({ id, amount, date, transactionId, description, accountName, accountColor }): DebtPaymentItem => ({
          id,
          amount,
          date,
          transaction:
            transactionId && description !== null && accountName !== null && accountColor !== null
              ? { id: transactionId, description, accountName, accountColor }
              : null,
        }),
      );
    const { paid, remaining } = debtBalance(d.amount, own);
    return {
      id: d.id,
      direction: d.direction,
      name: d.name,
      amount: d.amount,
      matchType: d.matchType,
      pattern: d.pattern,
      dueDate: d.dueDate,
      startDate: d.startDate,
      closedAt: d.closedAt,
      split: d.split,
      paid,
      remaining,
      status: debtStatus(remaining, d.closedAt),
      payments: own,
    };
  });
});

export async function listOpenDebts(): Promise<DebtListItem[]> {
  return (await listDebts()).filter((d) => d.status === "open");
}
