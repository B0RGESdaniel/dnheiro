import { sql } from "drizzle-orm";
import { accounts, transactions } from "@/db/schema";

/**
 * What a review question shows of a transaction (`ReviewTransaction`). The previews select it
 * with their candidates (joining `accounts`), so the review needs no second trip to show them.
 */
export const reviewColumns = {
  id: transactions.id,
  date: transactions.date,
  amount: transactions.amount,
  description: transactions.description,
  accountName: accounts.name,
  accountColor: accounts.color,
  reviewed: sql<boolean>`${transactions.reviewedAt} is not null`,
};
