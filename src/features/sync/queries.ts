import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_LIFE, SETUP, requireOwner } from "@/lib/cache";
import { and, eq, max, ne } from "drizzle-orm";
import { db } from "@/db";
import { accounts, transactions } from "@/db/schema";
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

/** When an account was last synced: every non-preview sync records each account's balance. Cached until a write. */
export async function lastSyncAt(): Promise<Date | null> {
  return lastSyncFor(await requireOwner());
}

async function lastSyncFor(_owner: string): Promise<Date | null> {
  "use cache";
  cacheTag(SETUP);
  cacheLife(CACHE_LIFE);
  const [row] = await db.select({ at: max(accounts.balanceUpdatedAt) }).from(accounts);
  return row?.at ?? null;
}
