import "server-only";
import { and, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, transactions, transferRejections } from "@/db/schema";
import { reviewColumns } from "@/features/review/columns";
import type { IsoDate } from "@/lib/dates";
import { matchTransfers, pairKey, transferWindowStart, type TransferReview } from "./match";

/** `since`: only what decides outflows from that date on (the whole history without it). */
async function loadInput(since?: IsoDate) {
  const [candidates, rejected] = await Promise.all([
    db
      .select({ ...reviewColumns, accountId: transactions.accountId })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          eq(accounts.type, "checking"),
          ne(transactions.kind, "transfer"),
          eq(transactions.isPending, false),
          isNull(transactions.paymentForBillId),
          isNull(transactions.recurringExpenseId),
          ne(transactions.amount, 0),
          since ? gte(transactions.date, transferWindowStart(since)) : undefined,
        ),
      ),
    db.select().from(transferRejections),
  ]);
  return { candidates, rejections: new Set(rejected.map((r) => pairKey(r.outflowId, r.inflowId))) };
}

type Candidate = Awaited<ReturnType<typeof loadInput>>["candidates"][number];

/**
 * What matching would do now, without writing; with `since`, only for outflows from that date on.
 * `transactions` has the legs to show, so the review needs no second trip.
 */
export async function previewTransferMatch({ since }: { since?: IsoDate } = {}): Promise<{
  pairs: number;
  review: TransferReview[];
  transactions: Map<string, Candidate>;
}> {
  const { candidates, rejections } = await loadInput(since);
  const { pairs, review } = matchTransfers(candidates, rejections);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  if (!since) return { pairs: pairs.length, review, transactions: byId };
  const inWindow = (outflowId: string) => (byId.get(outflowId)?.date ?? "") >= since;
  return { pairs: pairs.filter((p) => inWindow(p.outflowId)).length, review: review.filter((r) => inWindow(r.outflowId)), transactions: byId };
}

/**
 * Marks both legs as a transfer, pointing at each other; skipped if either was taken meanwhile.
 * `reviewed` when the user picked the pair: both legs leave Revisão's new transactions.
 */
export async function pairLegs(outflowId: string, inflowId: string, { reviewed = false } = {}): Promise<boolean> {
  const free = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(inArray(transactions.id, [outflowId, inflowId]), ne(transactions.kind, "transfer")));
  if (free.length !== 2) return false;
  const review = reviewed ? { reviewedAt: sql`coalesce(${transactions.reviewedAt}, now())` } : {};
  await db.batch([
    db.update(transactions).set({ kind: "transfer", transferPeerId: inflowId, ...review }).where(eq(transactions.id, outflowId)),
    db.update(transactions).set({ kind: "transfer", transferPeerId: outflowId, ...review }).where(eq(transactions.id, inflowId)),
  ]);
  return true;
}

/** Pairs own-account transfers found unambiguously. Returns how many pairs. */
export async function runTransferMatch(): Promise<number> {
  const { candidates, rejections } = await loadInput();
  let paired = 0;
  for (const pair of matchTransfers(candidates, rejections).pairs) {
    if (await pairLegs(pair.outflowId, pair.inflowId)) paired++;
  }
  return paired;
}

/**
 * Undoes detected pairs among `ids` (either leg): both legs stop being transfers and the
 * pair is remembered as rejected. Rows without a peer are left to the caller.
 */
export async function unpairTransfers(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const legs = await db
    .select({ id: transactions.id, amount: transactions.amount, peerId: transactions.transferPeerId })
    .from(transactions)
    .where(and(inArray(transactions.id, ids), isNotNull(transactions.transferPeerId)));
  if (legs.length === 0) return;
  const pairs = legs.map((l) => (l.amount < 0 ? { outflowId: l.id, inflowId: l.peerId! } : { outflowId: l.peerId!, inflowId: l.id }));
  const all = [...new Set(pairs.flatMap((p) => [p.outflowId, p.inflowId]))];
  await db.batch([
    db.insert(transferRejections).values(pairs).onConflictDoNothing(),
    db
      .update(transactions)
      .set({ kind: "regular", transferPeerId: null })
      .where(or(inArray(transactions.id, all), inArray(transactions.transferPeerId, all))),
  ]);
}
