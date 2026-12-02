import "server-only";
import { isNotNull, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { accountSnapshots, accounts, investmentMovements, investmentSnapshots, investments } from "@/db/schema";
import { todayInSaoPaulo } from "@/lib/dates";
import { pluggySource } from "@/sources/pluggy/source";

export type InvestmentSyncResult = {
  /** Holdings with a balance. */
  active: number;
  /** Their total (cents, net of taxes). */
  total: number;
  /** Movements read from Pluggy (buys, sells, income), new or already stored. */
  movements: number;
  error?: string;
};

/**
 * Replaces stored investments with Pluggy's current list. Ones Pluggy stops returning are
 * removed, so a stale balance never lingers in the net worth.
 */
export async function syncInvestments({ dryRun }: { dryRun: boolean }): Promise<InvestmentSyncResult> {
  let fetched;
  try {
    fetched = await pluggySource.fetchInvestments();
  } catch (error) {
    return { active: 0, total: 0, movements: 0, error: errorMessage(error) };
  }
  const withBalance = fetched.filter((i) => i.balance !== 0);
  const base = { active: withBalance.length, total: withBalance.reduce((s, i) => s + i.balance, 0) };
  if (dryRun) return { ...base, movements: 0 };

  if (fetched.length === 0) {
    await db.delete(investments);
    return { ...base, movements: 0 };
  }
  const now = new Date();
  // New holdings arrive without a goal and unreviewed (shown as new in Metas); known ones keep theirs.
  // One batch = one transaction (neon-http has no interactive transactions).
  await db.batch([
    db
      .insert(investments)
      .values(fetched.map((i) => ({ ...i, updatedAt: now })))
      .onConflictDoUpdate({
        target: investments.externalId,
        set: {
          name: sql`excluded.name`,
          type: sql`excluded.type`,
          subtype: sql`excluded.subtype`,
          status: sql`excluded.status`,
          issuer: sql`excluded.issuer`,
          institution: sql`excluded.institution`,
          balance: sql`excluded.balance`,
          withdrawable: sql`excluded.withdrawable`,
          grossAmount: sql`excluded.gross_amount`,
          investedAmount: sql`excluded.invested_amount`,
          dueDate: sql`excluded.due_date`,
          gracePeriodDate: sql`excluded.grace_period_date`,
          rate: sql`excluded.rate`,
          rateType: sql`excluded.rate_type`,
          updatedAt: now,
        },
      }),
    db.delete(investments).where(notInArray(investments.externalId, fetched.map((i) => i.externalId))),
  ]);
  try {
    return { ...base, movements: await syncMovements(fetched.map((i) => i.externalId)) };
  } catch (error) {
    // The balances are in; only the history is behind until the next sync.
    return { ...base, movements: 0, error: `Movimentações: ${errorMessage(error)}` };
  }
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Upserts every movement Pluggy reports for the holdings; none is ever deleted. */
async function syncMovements(externalIds: string[]): Promise<number> {
  const movements = await pluggySource.fetchInvestmentMovements(externalIds);
  if (movements.length === 0) return 0;
  await db
    .insert(investmentMovements)
    .values(movements)
    .onConflictDoUpdate({
      target: investmentMovements.externalId,
      set: {
        date: sql`excluded.date`,
        type: sql`excluded.type`,
        movementType: sql`excluded.movement_type`,
        amount: sql`excluded.amount`,
        description: sql`excluded.description`,
      },
    });
  return movements.length;
}

/** Records today's balance of each account and holding from stored data; later syncs on the same day overwrite them. */
export async function takeBalanceSnapshots(): Promise<void> {
  const [held, balances] = await Promise.all([
    db
      .select({ externalId: investments.externalId, balance: investments.balance, investedAmount: investments.investedAmount })
      .from(investments),
    db.select({ id: accounts.id, balance: accounts.balance }).from(accounts).where(isNotNull(accounts.balance)),
  ]);
  const date = todayInSaoPaulo();
  const withBalance = held.filter((h) => h.balance !== 0);
  if (withBalance.length > 0) {
    await db
      .insert(investmentSnapshots)
      .values(withBalance.map((h) => ({ investmentExternalId: h.externalId, date, balance: h.balance, investedAmount: h.investedAmount })))
      .onConflictDoUpdate({
        target: [investmentSnapshots.investmentExternalId, investmentSnapshots.date],
        set: { balance: sql`excluded.balance`, investedAmount: sql`excluded.invested_amount` },
      });
  }
  if (balances.length > 0) {
    await db
      .insert(accountSnapshots)
      .values(balances.map((a) => ({ accountId: a.id, date, balance: a.balance ?? 0 })))
      .onConflictDoUpdate({ target: [accountSnapshots.accountId, accountSnapshots.date], set: { balance: sql`excluded.balance` } });
  }
}
