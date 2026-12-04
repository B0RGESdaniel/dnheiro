import "server-only";
import { and, eq, gt, gte, inArray, isNull, lte, ne, not, sql } from "drizzle-orm";
import { db } from "@/db";
import { splitRejections, splitSettlements, splits, transactions } from "@/db/schema";
import { settlementRejectionKey, settlementWindow, suggestSettlements, type SettlementSuggestion } from "./split";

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

/** Inflows that may settle an open split, for the review. Derived: nothing is stored. */
export async function previewSettlementSuggestions(open: OpenSplitItem[]): Promise<SettlementSuggestion[]> {
  if (open.length === 0) return [];
  const windows = open.map((s) => settlementWindow(s.date));
  const from = windows.map((w) => w.from).sort()[0]!;
  const to = windows.map((w) => w.to).sort().at(-1)!;

  const settling = db.select({ id: splitSettlements.transactionId }).from(splitSettlements);
  const [inflows, rejections] = await Promise.all([
    db
      .select({ id: transactions.id, date: transactions.date, amount: transactions.amount })
      .from(transactions)
      .where(
        and(
          gt(transactions.amount, 0),
          ne(transactions.kind, "transfer"),
          gte(transactions.date, from),
          lte(transactions.date, to),
          // An inflow already used in a settlement isn't asked about again.
          not(inArray(transactions.id, settling)),
        ),
      ),
    db
      .select({ transactionId: splitRejections.transactionId, splitId: splitRejections.splitId })
      .from(splitRejections)
      .where(inArray(splitRejections.splitId, open.map((s) => s.id))),
  ]);
  return suggestSettlements(
    open.map(({ id, date, remaining }) => ({ id, date, remaining })),
    inflows,
    new Set(rejections.map((r) => settlementRejectionKey(r.transactionId, r.splitId))),
  );
}
