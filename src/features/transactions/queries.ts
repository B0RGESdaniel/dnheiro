import "server-only";
import { and, count, desc, eq, gt, gte, ilike, inArray, isNull, lt, not, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, bills, categories, debtPayments, debts, projects, recurringExpenses, reserves, transactions } from "@/db/schema";
import { labeledTree } from "@/features/categories/tree";
import { normalizeDescription } from "@/features/import/normalize";
import { escapeLike, OPEN_BILL, PAGE_SIZE, UNCATEGORIZED, type TransactionFilters } from "./filters";
import { ownAmount } from "@/features/debts/split-sql";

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
  /** Paid with a fund's money: out of the month's spending. */
  paidByFund: { id: string; name: string; color: string } | null;
  /** Seen by the user (null `reviewed_at` = new from a sync or import). */
  reviewed: boolean;
  /** Name of the fixed expense this transaction is an occurrence of. */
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
const splitDebt = alias(debts, "split_debt");
const settledDebt = alias(debts, "settled_debt");
const settledPayment = alias(debtPayments, "settled_payment");
/** One inflow may pay back several splits. */
// In raw SQL an alias renders as its name only, so the tables are spelled out.
const settledBy = sql`from ${debtPayments} ${settledPayment} inner join ${debts} ${settledDebt} on ${settledDebt.id} = ${settledPayment.debtId}
  where ${settledPayment.transactionId} = ${transactions.id} and ${settledDebt.split}`;

export type TransactionTotals = { income: number; expense: number; count: number };

/** Everything matching the filters, on every page. Only touches `transactions` columns. */
export function transactionsWhere(f: TransactionFilters): SQL | undefined {
  const conditions: SQL[] =
    f.billId === OPEN_BILL
      ? [
          isNull(transactions.billId),
          // After the card's last closed bill, as the open amount on the bills page.
          sql`${transactions.date} > coalesce((select max(${bills.closeDate}) from ${bills} where ${bills.accountId} = ${transactions.accountId}), '-infinity'::date)`,
        ]
      : f.billId
        ? [eq(transactions.billId, f.billId)]
        : [gte(transactions.date, f.from), lt(transactions.date, f.to)];
  if (f.accountId) conditions.push(eq(transactions.accountId, f.accountId));
  if (f.categoryId === UNCATEGORIZED) conditions.push(isNull(transactions.categoryId));
  // A top-level category includes its subcategories.
  else if (f.categoryId) {
    const children = db.select({ id: categories.id }).from(categories).where(eq(categories.parentId, f.categoryId));
    const own = or(eq(transactions.categoryId, f.categoryId), inArray(transactions.categoryId, children));
    if (own) conditions.push(own);
  }
  if (f.projectId) conditions.push(eq(transactions.projectId, f.projectId));
  if (f.kind === "transfer") conditions.push(eq(transactions.isTransfer, true));
  else if (f.kind === "expense") conditions.push(not(transactions.isTransfer), lt(transactions.amount, 0));
  else if (f.kind === "income") conditions.push(not(transactions.isTransfer), gt(transactions.amount, 0));
  const q = normalizeDescription(f.q);
  // Searching the normalized column: accents and case don't matter.
  if (q) conditions.push(ilike(transactions.normalizedDescription, `%${escapeLike(q)}%`));
  return and(...conditions);
}

export async function listTransactions(f: TransactionFilters): Promise<TransactionListItem[]> {
  return selectTransactions(transactionsWhere(f), PAGE_SIZE, (f.page - 1) * PAGE_SIZE);
}

/** Not reviewed yet, and not already in `exclude`. */
function unreviewed(exclude: string[]): SQL | undefined {
  return and(isNull(transactions.reviewedAt), exclude.length > 0 ? notInArray(transactions.id, exclude) : undefined);
}

/**
 * The Inbox's transactions: the ones with a question (all of them, a handful), then the first
 * page of the ones only waiting for review. `waiting` counts the latter on every page.
 */
export async function listInboxTransactions(questionIds: string[]): Promise<{ asked: TransactionListItem[]; toReview: TransactionListItem[]; waiting: number }> {
  const [asked, toReview, [waiting]] = await Promise.all([
    questionIds.length > 0 ? selectTransactions(inArray(transactions.id, questionIds)) : Promise.resolve([]),
    selectTransactions(unreviewed(questionIds), PAGE_SIZE),
    db.select({ count: count() }).from(transactions).where(unreviewed(questionIds)),
  ]);
  return { asked, toReview, waiting: waiting?.count ?? 0 };
}

/** How many transactions the Inbox lists: unreviewed or with a question. */
export async function countInboxTransactions(questionIds: string[]): Promise<number> {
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
      fundId: reserves.id,
      fundName: reserves.name,
      fundColor: reserves.color,
      reviewed: sql<boolean>`${transactions.reviewedAt} is not null`,
      recurringName: recurringExpenses.name,
      peerAccountName: peerAccount.name,
      splitExpected: splitDebt.amount,
      splitClosed: sql<boolean>`${splitDebt.closedAt} is not null`,
      splitReceived: sql<number>`(select coalesce(sum(${debtPayments.amount}), 0) from ${debtPayments} where ${debtPayments.debtId} = ${splitDebt.id})`.mapWith(Number),
      settlesName: sql<string | null>`(select string_agg(${settledDebt.name}, ' + ' order by ${settledDebt.name}) ${settledBy})`,
      settlesAmount: sql<number | null>`(select sum(${settledPayment.amount}) ${settledBy})`.mapWith(Number),
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(recurringExpenses, eq(recurringExpenses.id, transactions.recurringExpenseId))
    .leftJoin(projects, eq(projects.id, transactions.projectId))
    .leftJoin(reserves, eq(reserves.id, transactions.paidByFundId))
    .leftJoin(peer, eq(peer.id, transactions.transferPeerId))
    .leftJoin(peerAccount, eq(peerAccount.id, peer.accountId))
    .leftJoin(splitDebt, eq(splitDebt.sourceTransactionId, transactions.id))
    .where(where)
    .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
    .offset(offset);
  const rows = await (limit === undefined ? query : query.limit(limit));

  return rows.map(({ installmentNumber, installmentTotal, projectId, projectName, projectColor, fundId, fundName, fundColor, splitExpected, splitClosed, splitReceived, settlesName, settlesAmount, ...row }) => ({
    ...row,
    settles: settlesName !== null && settlesAmount !== null ? { name: settlesName, amount: settlesAmount } : null,
    split: splitExpected !== null ? { expected: splitExpected, received: splitReceived, closed: splitClosed } : null,
    project: projectId && projectName && projectColor ? { id: projectId, name: projectName, color: projectColor } : null,
    paidByFund: fundId && fundName && fundColor ? { id: fundId, name: fundName, color: fundColor } : null,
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

/** For the pickers: tree order, subcategories labeled "Alimentação › Mercado"; `shortName` is the own name. */
export async function listCategoryOptions() {
  const rows = await db
    .select({ id: categories.id, name: categories.name, color: categories.color, parentId: categories.parentId })
    .from(categories);
  return labeledTree(rows.map((r) => ({ ...r, shortName: r.name })));
}
