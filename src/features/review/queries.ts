import "server-only";
import { and, eq, gt, gte, isNull, notExists, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { db } from "@/db";
import { accounts, splitSettlements, transactions } from "@/db/schema";
import { CATEGORIZED_SINCE } from "@/features/budget/queries";
import { previewProjectSuggestions } from "@/features/projects/service";
import type { ReviewItem as RecurringReview } from "@/features/recurring/match";
import { previewRecurringMatch } from "@/features/recurring/service";
import { previewSettlementSuggestions } from "@/features/splits/service";
import { previewTransferMatch } from "@/features/transfers/service";
import { countUnreviewed } from "@/features/transactions/queries";
import { reviewColumns } from "./columns";
import { splitReview, type ReviewItem, type ReviewTransaction } from "./items";
import { CACHE_LIFE, FINANCE, SETUP, requireOwner } from "@/lib/cache";
import { addDays, todayInSaoPaulo, type IsoDate } from "@/lib/dates";

/** Older ambiguous transfers aren't worth asking about (they'd flood the first run). */
const TRANSFER_REVIEW_DAYS = 60;

const keyOf = (item: RecurringReview) => `${item.kind}:${item.chargeId}:${item.period}`;

/** Only what the question shows: the previews' rows carry match-only columns too. */
const show = ({ id, date, amount, description, accountName, accountColor, reviewed }: ReviewTransaction): ReviewTransaction => ({
  id,
  date,
  amount,
  description,
  accountName,
  accountColor,
  reviewed,
});

async function transferReview(today: IsoDate): Promise<ReviewItem[]> {
  const since = addDays(today, -TRANSFER_REVIEW_DAYS);
  const { review, transactions: byId } = await previewTransferMatch({ since });
  return review.flatMap((r): ReviewItem[] => {
    const outflow = byId.get(r.outflowId);
    if (!outflow) return [];
    return [
      {
        key: `transfer:${r.outflowId}`,
        kind: "transfer",
        period: outflow.date.slice(0, 7),
        outflow: show(outflow),
        inflows: r.inflowIds.flatMap((id) => byId.get(id) ?? []).map(show),
      },
    ];
  });
}

async function projectReview(): Promise<ReviewItem[]> {
  const { suggestions, transactions: txById, projects: projectById } = await previewProjectSuggestions();
  return suggestions.flatMap((s): ReviewItem[] => {
    const transaction = txById.get(s.transactionId);
    if (!transaction) return [];
    return [
      {
        key: `project:${s.transactionId}`,
        kind: "project",
        period: transaction.date.slice(0, 7),
        transaction: show(transaction),
        projects: s.projectIds.flatMap((id) => projectById.get(id) ?? []),
      },
    ];
  });
}

/** "Is this inflow the settlement of split W?" */
async function settlementReview(): Promise<ReviewItem[]> {
  const { suggestions, open, transactions: txById } = await previewSettlementSuggestions();
  const splitById = new Map(open.map((s) => [s.id, s]));
  return suggestions.flatMap((s): ReviewItem[] => {
    const transaction = txById.get(s.transactionId);
    if (!transaction) return [];
    return [
      {
        key: `settlement:${s.transactionId}`,
        kind: "settlement",
        period: transaction.date.slice(0, 7),
        transaction,
        splits: s.splitIds.flatMap((id) => splitById.get(id) ?? []),
      },
    ];
  });
}

/** "Is this income?": unreviewed regular inflows with no category and no link, since categories are used. */
async function incomeReview(): Promise<ReviewItem[]> {
  const rows = await db
    .select(reviewColumns)
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        isNull(transactions.reviewedAt),
        eq(transactions.kind, "regular"),
        gt(transactions.amount, 0),
        isNull(transactions.categoryId),
        isNull(transactions.recurringChargeId),
        gte(transactions.date, `${CATEGORIZED_SINCE}-01`),
        notExists(db.select({ one: sql`1` }).from(splitSettlements).where(eq(splitSettlements.transactionId, transactions.id))),
      ),
    );
  return rows.map((transaction) => ({ key: `income:${transaction.id}`, kind: "income", period: transaction.date.slice(0, 7), transaction }));
}

/** Everything waiting for a decision, oldest period first. Derived on the fly: nothing is stored. */
async function listReviewItems(today: IsoDate): Promise<ReviewItem[]> {
  const [recurring, transfers, projectItems, settlementItems, incomeItems] = await Promise.all([
    previewRecurringMatch(today),
    transferReview(today),
    projectReview(),
    settlementReview(),
    incomeReview(),
  ]);
  const { charges, transactions: txById } = recurring;
  const items = recurring.review.flatMap((r): ReviewItem[] => {
    // A missing period is shown in Recorrentes, not asked here.
    if (r.kind === "missing") return [];
    const expense = charges.get(r.chargeId);
    if (!expense) return [];
    const base = { key: keyOf(r), expense, period: r.period };
    if (r.kind === "ambiguous") return [{ ...base, kind: "ambiguous", transactions: r.transactionIds.flatMap((id) => txById.get(id) ?? []).map(show) }];
    const transaction = txById.get(r.transactionId);
    return transaction ? [{ ...base, kind: "check", reason: r.reason, transaction: show(transaction) }] : [];
  });
  return [...items, ...transfers, ...projectItems, ...settlementItems, ...incomeItems].sort((a, b) => a.period.localeCompare(b.period));
}

/**
 * Revisão for the page: questions by transaction, asked in the side panel, and how many
 * transactions A revisar lists (unreviewed or with a question). Deduped per request, and cached
 * across requests until a write; today is part of the key, so it rolls over at midnight.
 */
export const getReview = cache(async () => reviewFor(await requireOwner(), todayInSaoPaulo()));

async function reviewFor(_owner: string, today: IsoDate) {
  "use cache";
  cacheTag(FINANCE, SETUP);
  cacheLife(CACHE_LIFE);
  const [items, unreviewed] = await Promise.all([listReviewItems(today), countUnreviewed()]);
  const { questions, reviewedAsked } = splitReview(items);
  return { questions, count: unreviewed + reviewedAsked };
}

/** Everything Revisão lists: transactions unreviewed or with a question. */
export async function reviewCount(): Promise<number> {
  return (await getReview()).count;
}
