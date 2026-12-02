import "server-only";
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, not, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, bills, categories, goalSpending, projects, recurringExpenses, splitSettlements, splits, transactions } from "@/db/schema";
import { normalizeDescription } from "@/features/import/normalize";
import { ANY_RECURRING, escapeLike, OPEN_BILL, PAGE_SIZE, UNCATEGORIZED, type TransactionFilters } from "./filters";
import { ownAmount } from "@/features/splits/split-sql";

export type TransactionListItem = {
  id: string;
  date: string;
  description: string;
  amount: number;
  isTransfer: boolean;
  /** Linked as the payment of a card bill (managed on the bills page). */
  paysBill: boolean;
  /** Open Finance card purchase not posted yet. */
  isPending: boolean;
  installment: string | null;
  accountName: string;
  accountColor: string;
  categoryId: string | null;
  project: { id: string; name: string; color: string } | null;
  /** The goal that paid it: out of the month's spending. */
  paidByGoalId: string | null;
  /** Seen by the user (null `reviewed_at` = new from a sync or import). */
  reviewed: boolean;
  /** The recurring item this transaction is an occurrence of. */
  recurringId: string | null;
  recurringName: string | null;
  /** Detected own-account transfer: the account of the other leg. */
  peerAccountName: string | null;
  /** Split expense ("Dividir"): what others owe back and what came back so far. */
  split: { expected: number; received: number; closed: boolean } | null;
  /** Paying back splits: their expenses' descriptions and how much of this inflow went to them. */
  settles: { name: string; amount: number } | null;
};

const peer = alias(transactions, "peer");
const peerAccount = alias(accounts, "peer_account");
const ownSplit = alias(splits, "own_split");
const settledSplit = alias(splits, "settled_split");
const settledExpense = alias(transactions, "settled_expense");
const settlement = alias(splitSettlements, "settlement");
/** One inflow may pay back several splits. */
// In raw SQL an alias renders as its name only, so the tables are spelled out.
const settledBy = sql`from ${splitSettlements} ${settlement}
  inner join ${splits} ${settledSplit} on ${settledSplit.id} = ${settlement.splitId}
  inner join ${transactions} ${settledExpense} on ${settledExpense.id} = ${settledSplit.transactionId}
  where ${settlement.transactionId} = ${transactions.id}`;

export type TransactionTotals = { income: number; expense: number; count: number };

/** Everything matching the filters, on every page. Only touches `transactions` columns. */
export function transactionsWhere(f: TransactionFilters): SQL | undefined {
  const period =
    f.billId === OPEN_BILL
      ? [
          isNull(transactions.billId),
          // After the card's last closed bill, as the open amount on the bills page.
          sql`${transactions.date} > coalesce((select max(${bills.closeDate}) from ${bills} where ${bills.accountId} = ${transactions.accountId}), '-infinity'::date)`,
        ]
      : f.billId
        ? [eq(transactions.billId, f.billId)]
        : [gte(transactions.date, f.from), lt(transactions.date, f.to)];
  return and(...period, ...narrowing(f));
}

/** The filters besides the period (and the bill). */
function narrowing(f: TransactionFilters): SQL[] {
  const conditions: SQL[] = [];
  if (f.accountId) conditions.push(eq(transactions.accountId, f.accountId));
  if (f.categoryId === UNCATEGORIZED) conditions.push(isNull(transactions.categoryId));
  else if (f.categoryId) conditions.push(eq(transactions.categoryId, f.categoryId));
  if (f.projectId) conditions.push(eq(transactions.projectId, f.projectId));
  if (f.kind === "transfer") conditions.push(eq(transactions.isTransfer, true));
  else if (f.kind === "expense") conditions.push(not(transactions.isTransfer), lt(transactions.amount, 0));
  else if (f.kind === "income") conditions.push(not(transactions.isTransfer), gt(transactions.amount, 0));
  if (f.recurring === ANY_RECURRING) conditions.push(isNotNull(transactions.recurringExpenseId));
  else if (f.recurring) conditions.push(eq(transactions.recurringExpenseId, f.recurring));
  if (f.review === "pending") conditions.push(isNull(transactions.reviewedAt));
  else if (f.review === "reviewed") conditions.push(isNotNull(transactions.reviewedAt));
  const q = normalizeDescription(f.q);
  // Searching the normalized column: accents and case don't matter.
  if (q) conditions.push(ilike(transactions.normalizedDescription, `%${escapeLike(q)}%`));
  return conditions;
}

export async function listTransactions(f: TransactionFilters): Promise<TransactionListItem[]> {
  return selectTransactions(transactionsWhere(f), PAGE_SIZE, (f.page - 1) * PAGE_SIZE);
}

/** Not reviewed yet, and not already in `exclude`. */
function unreviewed(exclude: string[]): SQL | undefined {
  return and(isNull(transactions.reviewedAt), exclude.length > 0 ? notInArray(transactions.id, exclude) : undefined);
}

/**
 * The Revisão tab, from any period, narrowed by the other filters: the transactions with a question
 * (all of them, a handful), then the first page of the ones only waiting for review. `waiting`
 * counts the latter on every page.
 */
export async function listReviewTransactions(
  f: TransactionFilters,
  questionIds: string[],
): Promise<{ asked: TransactionListItem[]; toReview: TransactionListItem[]; waiting: number }> {
  const narrow = narrowing({ ...f, review: null });
  const pending = and(unreviewed(questionIds), ...narrow);
  const [asked, toReview, [waiting]] = await Promise.all([
    questionIds.length > 0 ? selectTransactions(and(inArray(transactions.id, questionIds), ...narrow)) : Promise.resolve([]),
    selectTransactions(pending, PAGE_SIZE),
    db.select({ count: count() }).from(transactions).where(pending),
  ]);
  return { asked, toReview, waiting: waiting?.count ?? 0 };
}

/** The first rows of Revisão without filters, for the Início: questions first, then the newest waiting. */
export async function listReviewPreview(questionIds: string[], limit: number): Promise<TransactionListItem[]> {
  const asked = questionIds.length > 0 ? await selectTransactions(inArray(transactions.id, questionIds), limit) : [];
  if (asked.length >= limit) return asked;
  return [...asked, ...(await selectTransactions(unreviewed(questionIds), limit - asked.length))];
}

/** How many transactions the Revisão tab lists without filters: unreviewed or with a question. */
export async function countReviewTransactions(questionIds: string[]): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(transactions)
    .where(questionIds.length > 0 ? or(isNull(transactions.reviewedAt), inArray(transactions.id, questionIds)) : isNull(transactions.reviewedAt));
  return row?.count ?? 0;
}

async function selectTransactions(where: SQL | undefined, limit?: number, offset = 0): Promise<TransactionListItem[]> {
  const query = db
    .select({
      id: transactions.id,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      isTransfer: transactions.isTransfer,
      paysBill: sql<boolean>`${transactions.paymentForBillId} is not null`,
      isPending: transactions.isPending,
      installmentNumber: transactions.installmentNumber,
      installmentTotal: transactions.installmentTotal,
      accountName: accounts.name,
      accountColor: accounts.color,
      categoryId: transactions.categoryId,
      projectId: projects.id,
      projectName: projects.name,
      projectColor: projects.color,
      reviewed: sql<boolean>`${transactions.reviewedAt} is not null`,
      paidByGoalId: sql<string | null>`(select ${goalSpending.goalId} from ${goalSpending} where ${goalSpending.transactionId} = ${transactions.id})`,
      recurringId: recurringExpenses.id,
      recurringName: recurringExpenses.name,
      peerAccountName: peerAccount.name,
      splitExpected: ownSplit.expectedBack,
      splitClosed: sql<boolean>`${ownSplit.closedAt} is not null`,
      splitReceived: sql<number>`(select coalesce(sum(${splitSettlements.amount}), 0) from ${splitSettlements} where ${splitSettlements.splitId} = ${ownSplit.id})`.mapWith(Number),
      settlesName: sql<string | null>`(select string_agg(${settledExpense.description}, ' + ' order by ${settledExpense.description}) ${settledBy})`,
      settlesAmount: sql<number | null>`(select sum(${settlement.amount}) ${settledBy})`.mapWith(Number),
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(recurringExpenses, eq(recurringExpenses.id, transactions.recurringExpenseId))
    .leftJoin(projects, eq(projects.id, transactions.projectId))
    .leftJoin(peer, eq(peer.id, transactions.transferPeerId))
    .leftJoin(peerAccount, eq(peerAccount.id, peer.accountId))
    .leftJoin(ownSplit, eq(ownSplit.transactionId, transactions.id))
    .where(where)
    .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
    .offset(offset);
  const rows = await (limit === undefined ? query : query.limit(limit));

  return rows.map(({ installmentNumber, installmentTotal, projectId, projectName, projectColor, splitExpected, splitClosed, splitReceived, settlesName, settlesAmount, ...row }) => ({
    ...row,
    settles: settlesName !== null && settlesAmount !== null ? { name: settlesName, amount: settlesAmount } : null,
    split: splitExpected !== null ? { expected: splitExpected, received: splitReceived, closed: splitClosed } : null,
    project: projectId && projectName && projectColor ? { id: projectId, name: projectName, color: projectColor } : null,
    installment: installmentNumber && installmentTotal ? `${installmentNumber}/${installmentTotal}` : null,
  }));
}

/** Totals for everything matching the filters (all pages). Transfers don't count. */
export async function sumTransactions(f: TransactionFilters): Promise<TransactionTotals> {
  const [row] = await db
    .select({
      income: sql<number>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} > 0 and not ${transactions.isTransfer}), 0)::bigint`,
      expense: sql<number>`coalesce(sum(${ownAmount}) filter (where ${transactions.amount} < 0 and not ${transactions.isTransfer}), 0)::bigint`,
      count: count(),
    })
    .from(transactions)
    .where(transactionsWhere(f));
  return { income: Number(row?.income ?? 0), expense: Number(row?.expense ?? 0), count: row?.count ?? 0 };
}

/** For the pickers, by name. */
export async function listCategoryOptions() {
  return db.select({ id: categories.id, name: categories.name, color: categories.color }).from(categories).orderBy(asc(categories.name));
}
