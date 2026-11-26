"use server";

import { and, inArray, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { transactions } from "@/db/schema";
import { requireSession } from "@/lib/session";

/** The Inbox shows at most this many at once; confirming goes by what is on screen. */
const MAX_CONFIRM = 1000;

/**
 * Takes new transactions out of the Inbox as they are: their category (or none) and transfer flag
 * stay, and count as decided, like a manual edit. Only the ids the user saw, never "everything
 * pending" (a sync may have brought more meanwhile).
 */
export async function confirmTransactions(ids: string[]): Promise<{ ok: true; confirmed: number } | { ok: false; message: string }> {
  await requireSession();
  const input = z.array(z.uuid()).min(1).max(MAX_CONFIRM).safeParse(ids);
  if (!input.success) return { ok: false, message: "Dados inválidos" };

  const confirmed = await db
    .update(transactions)
    .set({ reviewedAt: new Date() })
    .where(and(inArray(transactions.id, input.data), isNull(transactions.reviewedAt)))
    .returning({ id: transactions.id });
  refresh();
  return { ok: true, confirmed: confirmed.length };
}
