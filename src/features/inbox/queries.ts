import "server-only";
import { and, eq, gt, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { db } from "@/db";
import { accounts, projects, recurringExpenses, transactions } from "@/db/schema";
import { previewProjectSuggestions } from "@/features/projects/service";
import type { ReviewItem } from "@/features/recurring/match";
import { previewRecurringMatch } from "@/features/recurring/service";
import { previewTransferMatch } from "@/features/transfers/service";
import type { Cadence, Direction, Period } from "@/features/recurring/schedule";
import { todayInSaoPaulo, type IsoDate } from "@/lib/dates";

/** How far from the expected date the "pick the transaction" list looks. */
const PICKER_DAYS = 15;
/** Older ambiguous transfers aren't worth asking about (they'd flood the first run). */
const TRANSFER_REVIEW_DAYS = 60;

export type InboxExpense = { id: string; name: string; direction: Direction; expectedAmount: number; cadence: Cadence };
export type InboxTransaction = {
  id: string;
  date: IsoDate;
  amount: number;
  description: string;
  accountName: string;
  accountColor: string;
};

export type InboxItem =
  | { key: string; kind: "ambiguous"; expense: InboxExpense; period: Period; transactions: InboxTransaction[] }
  | { key: string; kind: "check"; reason: "amount" | "date"; expense: InboxExpense; period: Period; transaction: InboxTransaction }
  | { key: string; kind: "missing"; expense: InboxExpense; period: Period; expected: IsoDate; candidates: InboxTransaction[] }
  | { key: string; kind: "transfer"; period: Period; outflow: InboxTransaction; inflows: InboxTransaction[] }
  | { key: string; kind: "project"; period: Period; transaction: InboxTransaction; projects: InboxProject[] };

export type InboxProject = { id: string; name: string; color: string };

const keyOf = (item: ReviewItem) => `${item.kind}:${item.expenseId}:${item.period}`;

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

/** Unlinked transactions of the right sign near the expected date, to pick a missing period's occurrence by hand. */
async function pickerCandidates(expected: IsoDate, direction: Direction): Promise<InboxTransaction[]> {
  return db
    .select(txColumns)
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        direction === "out" ? lt(transactions.amount, 0) : gt(transactions.amount, 0),
        isNull(transactions.recurringExpenseId),
        gte(transactions.date, shiftDays(expected, -PICKER_DAYS)),
        lte(transactions.date, shiftDays(expected, PICKER_DAYS)),
      ),
    )
    .orderBy(transactions.date);
}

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
  return review.flatMap((r): InboxItem[] => {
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

async function projectReview(): Promise<InboxItem[]> {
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
  return suggestions.flatMap((s): InboxItem[] => {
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

/** Everything waiting for a decision, oldest period first. Derived on the fly: nothing is stored. */
export async function listInboxItems(): Promise<InboxItem[]> {
  const [{ review }, transfers, projectItems] = await Promise.all([previewRecurringMatch(), transferReview(), projectReview()]);
  const others = [...transfers, ...projectItems];
  if (review.length === 0) return others.sort((a, b) => a.period.localeCompare(b.period));

  const txIds = review.flatMap((r) => (r.kind === "ambiguous" ? r.transactionIds : r.kind === "check" ? [r.transactionId] : []));
  const [expenses, txs] = await Promise.all([
    db
      .select({
        id: recurringExpenses.id,
        name: recurringExpenses.name,
        direction: recurringExpenses.direction,
        expectedAmount: recurringExpenses.expectedAmount,
        cadence: recurringExpenses.cadence,
      })
      .from(recurringExpenses)
      .where(inArray(recurringExpenses.id, [...new Set(review.map((r) => r.expenseId))])),
    txIds.length > 0
      ? db
          .select(txColumns)
          .from(transactions)
          .innerJoin(accounts, eq(accounts.id, transactions.accountId))
          .where(inArray(transactions.id, txIds))
      : Promise.resolve([]),
  ]);
  const expenseById = new Map(expenses.map((e) => [e.id, e]));
  const txById = new Map(txs.map((t) => [t.id, t]));

  const items = await Promise.all(
    review.map(async (r): Promise<InboxItem | null> => {
      const expense = expenseById.get(r.expenseId);
      if (!expense) return null;
      const base = { key: keyOf(r), expense, period: r.period };
      switch (r.kind) {
        case "ambiguous":
          return { ...base, kind: "ambiguous", transactions: r.transactionIds.flatMap((id) => txById.get(id) ?? []) };
        case "check": {
          const transaction = txById.get(r.transactionId);
          return transaction ? { ...base, kind: "check", reason: r.reason, transaction } : null;
        }
        case "missing":
          return { ...base, kind: "missing", expected: r.expected, candidates: await pickerCandidates(r.expected, expense.direction) };
      }
    }),
  );
  return [...items.filter((i): i is InboxItem => i !== null), ...others].sort((a, b) => a.period.localeCompare(b.period));
}

export async function inboxCount(): Promise<number> {
  return (await listInboxItems()).length;
}
