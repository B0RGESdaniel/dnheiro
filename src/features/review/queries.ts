import "server-only";
import { and, eq, gt, gte, inArray, isNull, notExists, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { accounts, projects, recurringCharges, recurringExpenses, splitSettlements, transactions } from "@/db/schema";
import { CATEGORIZED_SINCE } from "@/features/budget/queries";
import { previewProjectSuggestions } from "@/features/projects/service";
import type { ReviewItem as RecurringReview } from "@/features/recurring/match";
import { previewRecurringMatch } from "@/features/recurring/service";
import { listOpenSplits, previewSettlementSuggestions } from "@/features/splits/service";
import { previewTransferMatch } from "@/features/transfers/service";
import { countReviewTransactions } from "@/features/transactions/queries";
import { splitReview, type ReviewItem } from "./items";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";

/** Older ambiguous transfers aren't worth asking about (they'd flood the first run). */
const TRANSFER_REVIEW_DAYS = 60;

const keyOf = (item: RecurringReview) => `${item.kind}:${item.chargeId}:${item.period}`;

function shiftDays(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const txColumns = {
  id: transactions.id,
  date: transactions.date,
  amount: transactions.amount,
  description: transactions.description,
  accountName: accounts.name,
  accountColor: accounts.color,
};

async function transferReview() {
  const since = shiftDays(todayInSaoPaulo(), -TRANSFER_REVIEW_DAYS);
  const { review } = await previewTransferMatch();
  if (review.length === 0) return [];
  const ids = [...new Set(review.flatMap((r) => [r.outflowId, ...r.inflowIds]))];
  const rows = await db
    .select(txColumns)
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(inArray(transactions.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return review.flatMap((r): ReviewItem[] => {
    const outflow = byId.get(r.outflowId);
    if (!outflow || outflow.date < since) return [];
    return [
      {
        key: `transfer:${r.outflowId}`,
        kind: "transfer",
        period: outflow.date.slice(0, 7),
        outflow,
        inflows: r.inflowIds.flatMap((id) => byId.get(id) ?? []),
      },
    ];
  });
}

async function projectReview(): Promise<ReviewItem[]> {
  const suggestions = await previewProjectSuggestions();
  if (suggestions.length === 0) return [];
  const [txs, projectRows] = await Promise.all([
    db
      .select(txColumns)
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(inArray(transactions.id, suggestions.map((s) => s.transactionId))),
    db
      .select({ id: projects.id, name: projects.name, color: projects.color })
      .from(projects)
      .where(inArray(projects.id, [...new Set(suggestions.flatMap((s) => s.projectIds))])),
  ]);
  const txById = new Map(txs.map((t) => [t.id, t]));
  const projectById = new Map(projectRows.map((p) => [p.id, p]));
  return suggestions.flatMap((s): ReviewItem[] => {
    const transaction = txById.get(s.transactionId);
    if (!transaction) return [];
    return [
      {
        key: `project:${s.transactionId}`,
        kind: "project",
        period: transaction.date.slice(0, 7),
        transaction,
        projects: s.projectIds.flatMap((id) => projectById.get(id) ?? []),
      },
    ];
  });
}

/** "Is this inflow the settlement of split W?" */
async function settlementReview(): Promise<ReviewItem[]> {
  const open = await listOpenSplits();
  const suggestions = await previewSettlementSuggestions(open);
  if (suggestions.length === 0) return [];

  const txs = await db
    .select(txColumns)
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(inArray(transactions.id, suggestions.map((s) => s.transactionId)));
  const txById = new Map(txs.map((t) => [t.id, t]));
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
    .select(txColumns)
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

/** Everything waiting for a decision, oldest period first. Derived on the fly: nothing is stored. Deduped per request. */
export const listReviewItems = cache(async (): Promise<ReviewItem[]> => {
  const [{ review }, transfers, projectItems, settlementItems, incomeItems] = await Promise.all([
    previewRecurringMatch(),
    transferReview(),
    projectReview(),
    settlementReview(),
    incomeReview(),
  ]);
  const others = [...transfers, ...projectItems, ...settlementItems, ...incomeItems];
  // A missing period is shown in Recorrentes, not asked here.
  const asked = review.filter((r): r is Exclude<RecurringReview, { kind: "missing" }> => r.kind !== "missing");
  if (asked.length === 0) return others.sort((a, b) => a.period.localeCompare(b.period));

  const txIds = asked.flatMap((r) => (r.kind === "ambiguous" ? r.transactionIds : [r.transactionId]));
  const [charges, txs] = await Promise.all([
    db
      .select({
        id: recurringExpenses.id,
        chargeId: recurringCharges.id,
        name: recurringExpenses.name,
        expectedAmount: recurringCharges.expectedAmount,
        cadence: recurringExpenses.cadence,
      })
      .from(recurringCharges)
      .innerJoin(recurringExpenses, eq(recurringExpenses.id, recurringCharges.recurringExpenseId))
      .where(inArray(recurringCharges.id, [...new Set(asked.map((r) => r.chargeId))])),
    txIds.length > 0
      ? db
          .select(txColumns)
          .from(transactions)
          .innerJoin(accounts, eq(accounts.id, transactions.accountId))
          .where(inArray(transactions.id, txIds))
      : Promise.resolve([]),
  ]);
  const chargeById = new Map(charges.map((c) => [c.chargeId, c]));
  const txById = new Map(txs.map((t) => [t.id, t]));

  const items = asked.map((r): ReviewItem | null => {
    const expense = chargeById.get(r.chargeId);
    if (!expense) return null;
    const base = { key: keyOf(r), expense, period: r.period };
    if (r.kind === "ambiguous") return { ...base, kind: "ambiguous", transactions: r.transactionIds.flatMap((id) => txById.get(id) ?? []) };
    const transaction = txById.get(r.transactionId);
    return transaction ? { ...base, kind: "check", reason: r.reason, transaction } : null;
  });
  return [...items.filter((i): i is ReviewItem => i !== null), ...others].sort((a, b) => a.period.localeCompare(b.period));
});

/** Revisão split for the page: questions by transaction, asked in the side panel. Deduped per request. */
export const getReview = cache(async () => splitReview(await listReviewItems()));

/** Everything Revisão lists: transactions unreviewed or with a question. */
export async function reviewCount(): Promise<number> {
  const { questions } = await getReview();
  return countReviewTransactions(Object.keys(questions));
}
