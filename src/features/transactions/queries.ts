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
  // Within a filter the values are alternatives (or); the filters add up (and).
  const anyOf = (alternatives: (SQL | undefined)[]) => {
    const condition = or(...alternatives);
    if (condition) conditions.push(condition);
  };
  const ids = (values: string[], marker: string) => values.filter((v) => v !== marker);
  if (f.accountIds.length) conditions.push(inArray(transactions.accountId, f.accountIds));
  if (f.categoryIds.length) {
    const picked = ids(f.categoryIds, UNCATEGORIZED);
    anyOf([f.categoryIds.includes(UNCATEGORIZED) ? isNull(transactions.categoryId) : undefined, picked.length ? inArray(transactions.categoryId, picked) : undefined]);
  }
  if (f.projectIds.length) conditions.push(inArray(transactions.projectId, f.projectIds));
  const kind = {
    transfer: eq(transactions.isTransfer, true),
    expense: and(not(transactions.isTransfer), lt(transactions.amount, 0)),
    income: and(not(transactions.isTransfer), gt(transactions.amount, 0)),
  };
  if (f.kinds.length) anyOf(f.kinds.map((k) => kind[k]));
  if (f.recurring.length) {
    const picked = ids(f.recurring, ANY_RECURRING);
    anyOf([f.recurring.includes(ANY_RECURRING) ? isNotNull(transactions.recurringExpenseId) : undefined, picked.length ? inArray(transactions.recurringExpenseId, picked) : undefined]);
  }
  const review = { pending: isNull(transactions.reviewedAt), reviewed: isNotNull(transactions.reviewedAt) };
  if (f.review.length) anyOf(f.review.map((r) => review[r]));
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
 * A page of A revisar, on Início: the transactions with a question first (a handful, all loaded),
 * then the newest ones waiting for review.
 */
export async function listReviewPage(questionIds: string[], limit: number, offset: number): Promise<TransactionListItem[]> {
  const asked = questionIds.length > 0 ? await selectTransactions(inArray(transactions.id, questionIds)) : [];
  const page = asked.slice(offset, offset + limit);
  if (page.length >= limit) return page;
  return [...page, ...(await selectTransactions(unreviewed(questionIds), limit - page.length, Math.max(0, offset - asked.length)))];
}

/** Every transaction waiting for review, for "mark all as reviewed": the ids as listed when the page rendered. */
export async function listUnreviewedIds(limit: number): Promise<string[]> {
  const rows = await db.select({ id: transactions.id }).from(transactions).where(isNull(transactions.reviewedAt)).limit(limit);
  return rows.map((r) => r.id);
}

/** How many transactions A revisar lists: unreviewed or with a question. */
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
