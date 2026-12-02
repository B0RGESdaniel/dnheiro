import "server-only";
import { sql } from "drizzle-orm";
import { splitSettlements, splits, transactions } from "@/db/schema";

/**
 * What comes back on a split expense, in cents (0 when it isn't one): the expected amount, or
 * only what came back once the split is closed with a balance left (`splitBalance`).
 */
const splitBack = sql<number>`coalesce((
  select case
    when ${splits.closedAt} is null then ${splits.expectedBack}
    else least(${splits.expectedBack}, coalesce((select sum(${splitSettlements.amount}) from ${splitSettlements} where ${splitSettlements.splitId} = ${splits.id}), 0))
  end
  from ${splits}
  where ${splits.transactionId} = ${transactions.id}
), 0)`;

/** Part of an inflow used to pay back splits (a settlement); the rest of it is income. */
const settled = sql<number>`coalesce((
  select sum(${splitSettlements.amount}) from ${splitSettlements}
  where ${splitSettlements.transactionId} = ${transactions.id}
), 0)`;

/**
 * The amount that is mine, for the accrual totals: a split expense counts only my part, and an
 * inflow only what is left after paying back splits.
 */
export const ownAmount = sql<number>`(${transactions.amount} + ${splitBack} - ${settled})`;
