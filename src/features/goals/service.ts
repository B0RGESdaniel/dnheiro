import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { goalAllocations, goals, investments } from "@/db/schema";

/**
 * Records the first time each goal's saved (whole holdings' balances + parts) reaches its target.
 * Run on sync and after every action that changes allocations or what a goal paid.
 */
export async function recordReached(): Promise<void> {
  await db.execute(sql`
    update ${goals} set reached_at = now()
    where ${goals.reachedAt} is null and ${goals.archivedAt} is null
      and ${goals.targetAmount} <= (
        select coalesce(sum(coalesce(${goalAllocations.amount}, ${investments.balance})), 0)
        from ${goalAllocations} inner join ${investments} on ${investments.id} = ${goalAllocations.investmentId}
        where ${goalAllocations.goalId} = ${goals.id}
      )`);
}
