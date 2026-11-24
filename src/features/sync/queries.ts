import "server-only";
import { and, eq, max, ne } from "drizzle-orm";
import { db } from "@/db";
import { netWorthSnapshots, transactions } from "@/db/schema";
import type { IsoDate } from "@/lib/dates";

type Origin = "pluggy" | "file";

/** Latest transaction date of an account coming from (or not from) Open Finance. */
export async function latestDate(accountId: string, origin: Origin): Promise<IsoDate | null> {
  const [row] = await db
    .select({ latest: max(transactions.date) })
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, accountId),
        origin === "pluggy" ? eq(transactions.source, "pluggy") : ne(transactions.source, "pluggy"),
      ),
    );
  return row?.latest ?? null;
}

/** When the last full sync finished: every non-preview sync records the day's net worth. */
export async function lastSyncAt(): Promise<Date | null> {
  const [row] = await db.select({ at: max(netWorthSnapshots.takenAt) }).from(netWorthSnapshots);
  return row?.at ?? null;
}
