import "server-only";
import { notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { investments, netWorthSnapshots } from "@/db/schema";
import { todayInSaoPaulo } from "@/lib/dates";
import { pluggySource } from "@/sources/pluggy/source";
import { currentNetWorthParts } from "./queries";

export type InvestmentSyncResult = {
  /** Holdings with a balance. */
  active: number;
  /** Their total (cents, net of taxes). */
  total: number;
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
    return { active: 0, total: 0, error: error instanceof Error ? error.message : String(error) };
  }
  const withBalance = fetched.filter((i) => i.balance !== 0);
  const result = { active: withBalance.length, total: withBalance.reduce((s, i) => s + i.balance, 0) };
  if (dryRun) return result;

  if (fetched.length === 0) {
    await db.delete(investments);
    return result;
  }
  const now = new Date();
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
          balance: sql`excluded.balance`,
          grossAmount: sql`excluded.gross_amount`,
          investedAmount: sql`excluded.invested_amount`,
          dueDate: sql`excluded.due_date`,
          rate: sql`excluded.rate`,
          rateType: sql`excluded.rate_type`,
          updatedAt: now,
        },
      }),
    db.delete(investments).where(notInArray(investments.externalId, fetched.map((i) => i.externalId))),
  ]);
  return result;
}

/** Records today's net worth from stored data; later syncs on the same day overwrite it. */
export async function takeNetWorthSnapshot(): Promise<void> {
  const parts = await currentNetWorthParts();
  const takenAt = new Date();
  await db
    .insert(netWorthSnapshots)
    .values({ date: todayInSaoPaulo(takenAt), ...parts, takenAt })
    .onConflictDoUpdate({
      target: netWorthSnapshots.date,
      set: { cash: parts.cash, investments: parts.investments, cardDebt: parts.cardDebt, takenAt },
    });
}
