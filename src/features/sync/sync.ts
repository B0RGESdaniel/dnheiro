import "server-only";
import { and, eq, gte, inArray, min, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, bills, transactions, type Account } from "@/db/schema";
import { autoLinkBillPayments, findBillPaymentLinks } from "@/features/bills/auto-link-service";
import { prepareTransactions, type PreparedTransaction } from "@/features/import/prepare";
import { syncInvestments, takeBalanceSnapshots, type InvestmentSyncResult } from "@/features/net-worth/sync";
import { recordReached } from "@/features/goals/service";
import { previewRecurringMatch, runRecurringMatch } from "@/features/recurring/service";
import { previewTransferMatch, runTransferMatch } from "@/features/transfers/service";
import { loadCompiledRules } from "@/features/rules/queries";
import { SETUP, expireTags } from "@/lib/cache";
import { addMonths, todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { pluggySource } from "@/sources/pluggy/source";
import type { TransactionKind } from "@/features/transactions/kind";
import { splitByCutover } from "./cutover";
import { latestDate } from "./queries";
import { pairPostedWithPending, stalePendingIds, syncWindowStart, type StoredPending } from "./reconcile";

const INSERT_CHUNK = 500;
/** Open Finance keeps about a year of history. */
const FIRST_SYNC_MONTHS = 12;
/** Re-fetch this far back on every sync to catch transactions that posted late. */
const OVERLAP_DAYS = 30;

export type SyncSampleRow = {
  date: IsoDate;
  description: string;
  amount: number;
  kind: TransactionKind;
  isPending: boolean;
};

export type AccountSyncResult = {
  accountId: string;
  accountName: string;
  from: IsoDate;
  fetched: number;
  newCount: number;
  existingCount: number;
  /** Dropped because a file import already covers that period. */
  skippedByCutover: number;
  /** Of the fetched ones, not yet posted by the bank. */
  pendingCount: number;
  /** Stored pending rows the bank no longer returns (posted under a new id or cancelled). */
  removedPending: number;
  /** Pending rows the bank posted under a new id, updated in place to keep what was set on them. */
  carriedOver: number;
  bills: number;
  sample: SyncSampleRow[];
  error?: string;
};

function emptyResult(account: Account): AccountSyncResult {
  return {
    accountId: account.id,
    accountName: account.name,
    from: "",
    fetched: 0,
    newCount: 0,
    existingCount: 0,
    skippedByCutover: 0,
    pendingCount: 0,
    removedPending: 0,
    carriedOver: 0,
    bills: 0,
    sample: [],
  };
}

async function storedPending(accountId: string): Promise<StoredPending[]> {
  return db
    .select({
      id: transactions.id,
      externalId: transactions.externalId,
      date: transactions.date,
      amount: transactions.amount,
      normalizedDescription: transactions.normalizedDescription,
    })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.isPending, true)));
}

async function syncWindow(accountId: string): Promise<{ from: IsoDate; to: IsoDate }> {
  const today = todayInSaoPaulo();
  const [lastSynced, [oldest]] = await Promise.all([
    latestDate(accountId, "pluggy"),
    db
      .select({ date: min(transactions.date) })
      .from(transactions)
      .where(and(eq(transactions.accountId, accountId), eq(transactions.isPending, true))),
  ]);
  const from = syncWindowStart({
    firstSyncFrom: addMonths(today, -FIRST_SYNC_MONTHS),
    lastSynced,
    overlapDays: OVERLAP_DAYS,
    oldestPending: oldest?.date ?? null,
  });
  return { from, to: today };
}

async function existingIds(accountId: string, rows: PreparedTransaction[]): Promise<Set<string>> {
  if (rows.length === 0) return new Set();
  const found = await db
    .select({ externalId: transactions.externalId })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), inArray(transactions.externalId, rows.map((r) => r.externalId))));
  return new Set(found.map((r) => r.externalId));
}

/** Upserts the card's bills (unique by due date) and returns provider bill id → our id. */
async function upsertBills(account: Account): Promise<Map<string, string>> {
  const providerBills = await pluggySource.fetchBills(account.externalId!);
  const ids = new Map<string, string>();
  for (const bill of providerBills) {
    const [row] = await db
      .insert(bills)
      .values({ accountId: account.id, dueDate: bill.dueDate, closeDate: bill.closeDate, totalAmount: bill.totalAmount })
      .onConflictDoUpdate({
        target: [bills.accountId, bills.dueDate],
        set: { closeDate: bill.closeDate, totalAmount: bill.totalAmount },
      })
      .returning({ id: bills.id });
    if (row) ids.set(bill.externalId, row.id);
  }
  return ids;
}

async function syncAccount(account: Account, dryRun: boolean): Promise<AccountSyncResult> {
  const window = await syncWindow(account.id);
  const base = { accountId: account.id, accountName: account.name, from: window.from };

  const result = await pluggySource.fetchTransactions({ externalAccountId: account.externalId!, ...window });
  if ((result.kind === "bill") !== (account.type === "credit")) {
    return { ...emptyResult(account), from: window.from, error: "O tipo da conta na Pluggy não bate com o desta conta" };
  }

  const prepared = prepareTransactions(result.transactions, await loadCompiledRules(), result.kind);
  const { kept, skipped } = splitByCutover(prepared, await latestDate(account.id, "file"));
  const existing = await existingIds(account.id, kept);
  const fresh = kept.filter((t) => !existing.has(t.externalId));
  const pendingRows = await storedPending(account.id);
  const staleIds = new Set(stalePendingIds(pendingRows, new Set(prepared.map((t) => t.externalId)), window.from));
  // A stale row the bank posted under a new id is carried over (category, project, splits,
  // recurring link and review stay); the others were cancelled and go.
  const carry = pairPostedWithPending(
    pendingRows.filter((row) => staleIds.has(row.id)),
    fresh,
  );
  const carriedIds = new Set(carry.map((c) => c.externalId));
  const stale = [...staleIds].filter((id) => !carry.some((c) => c.pendingId === id));
  const added = fresh.filter((t) => !carriedIds.has(t.externalId));

  const summary: AccountSyncResult = {
    ...base,
    fetched: prepared.length,
    newCount: added.length,
    existingCount: kept.length - fresh.length,
    skippedByCutover: skipped,
    pendingCount: kept.filter((t) => t.isPending).length,
    removedPending: stale.length,
    carriedOver: carry.length,
    bills: 0,
    sample: added
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5)
      .map(({ date, description, amount, kind, isPending }) => ({
        date,
        description,
        amount,
        kind,
        isPending: isPending ?? false,
      })),
  };
  if (dryRun) {
    if (account.type === "credit") summary.bills = (await pluggySource.fetchBills(account.externalId!)).length;
    return summary;
  }

  const balance = result.balance !== undefined ? { balance: result.balance, balanceUpdatedAt: new Date() } : {};
  const providerUpdatedAt = result.providerUpdatedAt ? { providerUpdatedAt: result.providerUpdatedAt } : {};
  if (result.balance !== undefined || result.providerUpdatedAt) {
    await db
      .update(accounts)
      .set({ ...balance, ...providerUpdatedAt })
      .where(eq(accounts.id, account.id));
  }

  const billIds = account.type === "credit" ? await upsertBills(account) : new Map<string, string>();
  summary.bills = billIds.size;

  if (carry.length > 0) {
    const byExternalId = new Map(fresh.map((t) => [t.externalId, t]));
    const [first, ...rest] = carry.map(({ pendingId, externalId }) => {
      const t = byExternalId.get(externalId)!;
      // Unreviewed rows take the rules' result for the posted description; reviewed ones keep their edits.
      const unreviewed = (value: unknown, current: unknown) =>
        sql`case when ${transactions.reviewedAt} is null then ${value} else ${current} end`;
      return db
        .update(transactions)
        .set({
          externalId: t.externalId,
          date: t.date,
          amount: t.amount,
          description: t.description,
          normalizedDescription: t.normalizedDescription,
          installmentNumber: t.installment?.number ?? null,
          installmentTotal: t.installment?.total ?? null,
          isPending: t.isPending ?? false,
          billId: sql`coalesce(${t.externalBillId ? (billIds.get(t.externalBillId) ?? null) : null}, ${transactions.billId})`,
          categoryId: unreviewed(t.categoryId, transactions.categoryId),
          kind: sql`case when ${transactions.transferPeerId} is not null then 'transfer' else ${unreviewed(t.kind, transactions.kind)} end`,
        })
        .where(and(eq(transactions.id, pendingId), eq(transactions.accountId, account.id)));
    });
    await db.batch([first!, ...rest]);
  }

  // Drop superseded pending rows first, so the posted version never coexists with them.
  if (stale.length > 0) {
    await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.accountId, account.id),
          eq(transactions.isPending, true),
          gte(transactions.date, window.from),
          inArray(transactions.id, stale),
        ),
      );
  }

  for (let i = 0; i < kept.length; i += INSERT_CHUNK) {
    const values = kept.slice(i, i + INSERT_CHUNK).map((t) => ({
      accountId: account.id,
      externalId: t.externalId,
      date: t.date,
      amount: t.amount,
      description: t.description,
      normalizedDescription: t.normalizedDescription,
      categoryId: t.categoryId,
      kind: t.kind,
      billId: t.externalBillId ? (billIds.get(t.externalBillId) ?? null) : null,
      installmentNumber: t.installment?.number ?? null,
      installmentTotal: t.installment?.total ?? null,
      isPending: t.isPending ?? false,
      source: "pluggy" as const,
    }));
    // Existing rows keep manual edits (category, kind). The bill link fills in once
    // the bank closes the bill, and a row that was pending takes the bank's final values.
    const whilePending = (column: string, current: unknown) =>
      sql`case when ${transactions.isPending} then excluded.${sql.raw(column)} else ${current} end`;
    await db
      .insert(transactions)
      .values(values)
      .onConflictDoUpdate({
        target: [transactions.accountId, transactions.externalId],
        set: {
          billId: sql`coalesce(excluded.bill_id, ${transactions.billId})`,
          date: whilePending("date", transactions.date),
          amount: whilePending("amount", transactions.amount),
          description: whilePending("description", transactions.description),
          normalizedDescription: whilePending("normalized_description", transactions.normalizedDescription),
          installmentNumber: whilePending("installment_number", transactions.installmentNumber),
          installmentTotal: whilePending("installment_total", transactions.installmentTotal),
          isPending: sql`excluded.is_pending`,
        },
      });
  }
  return summary;
}

export type SyncRun = {
  accounts: AccountSyncResult[];
  /** Bill payments linked automatically (preview: currently linkable among stored data). */
  linkedPayments: number;
  /** Own-account transfers paired (preview: pairable among stored data). */
  pairedTransfers: number;
  /** Occurrences of fixed expenses linked (preview: linkable among stored data). */
  linkedRecurring: number;
  /** Null when the run was cancelled before reaching investments. */
  investments: InvestmentSyncResult | null;
  /** Stopped early: the accounts listed were processed in full, the rest were left untouched. */
  cancelled: boolean;
};

/**
 * Syncs every account connected to Open Finance, links bill payments, refreshes
 * investments and records today's balances. Errors are reported per account.
 *
 * An aborted `signal` stops between accounts, never in the middle of one. The automatic links
 * still run over what was written; investments and the balance snapshots are skipped, since
 * the balances would be partly stale. A real run expires every cached read, even when it fails
 * halfway: whatever it wrote shows up.
 */
export async function syncConnectedAccounts(options: { dryRun: boolean; signal?: AbortSignal }): Promise<SyncRun> {
  try {
    return await runSync(options);
  } finally {
    if (!options.dryRun) expireTags(SETUP);
  }
}

async function runSync({ dryRun, signal }: { dryRun: boolean; signal?: AbortSignal }): Promise<SyncRun> {
  const connected = await db.select().from(accounts).where(eq(accounts.source, "pluggy"));
  const results: AccountSyncResult[] = [];
  for (const account of connected) {
    if (signal?.aborted) break;
    try {
      results.push(await syncAccount(account, dryRun));
    } catch (error) {
      results.push({ ...emptyResult(account), error: error instanceof Error ? error.message : String(error) });
    }
  }
  const cancelled = signal?.aborted ?? false;
  if (cancelled && dryRun) {
    return { accounts: results, linkedPayments: 0, pairedTransfers: 0, linkedRecurring: 0, investments: null, cancelled };
  }
  const linkedPayments = dryRun ? (await findBillPaymentLinks()).length : await autoLinkBillPayments();
  const pairedTransfers = dryRun ? (await previewTransferMatch()).pairs : await runTransferMatch();
  const linkedRecurring = dryRun ? (await previewRecurringMatch()).links : await runRecurringMatch();
  if (cancelled) return { accounts: results, linkedPayments, pairedTransfers, linkedRecurring, investments: null, cancelled };
  const investments = await syncInvestments({ dryRun });
  if (!dryRun) {
    await takeBalanceSnapshots();
    await recordReached();
  }
  return { accounts: results, linkedPayments, pairedTransfers, linkedRecurring, investments, cancelled };
}
