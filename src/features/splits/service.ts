import "server-only";
import { and, eq, gt, gte, inArray, isNull, lte, ne, not, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, splitRejections, splitSettlements, splits, transactions } from "@/db/schema";
import { reviewColumns } from "@/features/review/columns";
import {
  SETTLEMENT_DAYS_AFTER,
  SETTLEMENT_DAYS_BEFORE,
  settlementRejectionKey,
  suggestSettlements,
  type SettlementSuggestion,
} from "./split";

export type OpenSplitItem = { id: string; description: string; date: string; expected: number; remaining: number };

/** Splits still waiting for something back, with the expense they belong to. */
export async function listOpenSplits(): Promise<OpenSplitItem[]> {
  const rows = await db
    .select({
      id: splits.id,
      description: transactions.description,
      date: transactions.date,
      expected: splits.expectedBack,
      received: sql<number>`coalesce((select sum(${splitSettlements.amount}) from ${splitSettlements} where ${splitSettlements.splitId} = ${splits.id}), 0)`.mapWith(Number),
    })
    .from(splits)
    .innerJoin(transactions, eq(transactions.id, splits.transactionId))
    .where(isNull(splits.closedAt));
  return rows.flatMap(({ received, ...s }) => (s.expected > received ? [{ ...s, remaining: s.expected - received }] : []));
}

const splitExpense = alias(transactions, "split_expense");
/** An aggregate of the open splits' expense dates (raw SQL spells the aliased table out). */
const openExpenseDates = (aggregate: SQL) =>
  sql`(select ${aggregate} from ${splits} inner join ${transactions} ${splitExpense} on ${splitExpense.id} = ${splits.transactionId} where ${splits.closedAt} is null)`;

/**
 * Inflows that may settle an open split, for the review, with the splits and inflows to show
 * them. One trip: the inflows' window comes from the open splits in a subquery. Derived: nothing is stored.
 */
export async function previewSettlementSuggestions() {
  const settling = db.select({ id: splitSettlements.transactionId }).from(splitSettlements);
  const [open, inflows, rejections] = await Promise.all([
    listOpenSplits(),
    db
      .select(reviewColumns)
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          gt(transactions.amount, 0),
          ne(transactions.kind, "transfer"),
          // Spanning every open split's window (settlementWindow); each split checks its own.
          gte(transactions.date, openExpenseDates(sql`min(${splitExpense.date}) - ${SETTLEMENT_DAYS_BEFORE}::int`)),
          lte(transactions.date, openExpenseDates(sql`max(${splitExpense.date}) + ${SETTLEMENT_DAYS_AFTER}::int`)),
          // An inflow already used in a settlement isn't asked about again.
          not(inArray(transactions.id, settling)),
        ),
      ),
    db
      .select({ transactionId: splitRejections.transactionId, splitId: splitRejections.splitId })
      .from(splitRejections)
      .where(inArray(splitRejections.splitId, db.select({ id: splits.id }).from(splits).where(isNull(splits.closedAt)))),
  ]);
  const suggestions: SettlementSuggestion[] =
    open.length === 0
      ? []
      : suggestSettlements(
          open.map(({ id, date, remaining }) => ({ id, date, remaining })),
          inflows,
          new Set(rejections.map((r) => settlementRejectionKey(r.transactionId, r.splitId))),
        );
  return { suggestions, open, transactions: new Map(inflows.map((t) => [t.id, t])) };
}
