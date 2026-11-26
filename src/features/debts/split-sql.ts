import "server-only";
import { sql } from "drizzle-orm";
import { debtPayments, debts, transactions } from "@/db/schema";

/**
 * What comes back on a split expense, in cents (0 when it isn't one): the expected amount, or
 * only what was paid once the split is closed with a balance left.
 */
const splitBack = sql<number>`coalesce((
  select case
    when ${debts.closedAt} is null then ${debts.amount}
    else least(${debts.amount}, coalesce((select sum(${debtPayments.amount}) from ${debtPayments} where ${debtPayments.debtId} = ${debts.id}), 0))
  end
  from ${debts}
  where ${debts.sourceTransactionId} = ${transactions.id}
), 0)`;

/** Part of an inflow used to pay back splits (a settlement); the rest of it is income. */
const settled = sql<number>`coalesce((
  select sum(${debtPayments.amount}) from ${debtPayments}
  inner join ${debts} on ${debts.id} = ${debtPayments.debtId}
  where ${debtPayments.transactionId} = ${transactions.id} and ${debts.split}
), 0)`;

/**
 * The amount that is mine, for the accrual totals: a split expense counts only my part, and an
 * inflow only what is left after paying back splits.
 */
export const ownAmount = sql<number>`(${transactions.amount} + ${splitBack} - ${settled})`;
