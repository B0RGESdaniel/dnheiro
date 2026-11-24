import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const accountSourceEnum = pgEnum("account_source", ["pluggy", "manual"]);
export const accountTypeEnum = pgEnum("account_type", ["checking", "credit"]);
export const transactionSourceEnum = pgEnum("transaction_source", [
  "ofx",
  "csv",
  "pluggy",
  "manual",
]);
export const ruleMatchTypeEnum = pgEnum("rule_match_type", ["contains", "regex"]);
export const ruleActionEnum = pgEnum("rule_action", ["categorize", "transfer"]);

const createdAt = timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: accountSourceEnum("source").notNull().default("manual"),
    // Provider id (e.g. Pluggy account id). Null for manual accounts.
    externalId: text("external_id"),
    name: text("name").notNull(),
    type: accountTypeEnum("type").notNull(),
    institution: text("institution").notNull(),
    // Credit cards only: day of month the bill closes / is due. Used to prefill bills on import.
    closingDay: integer("closing_day"),
    dueDay: integer("due_day"),
    // Open Finance accounts: balance reported by the bank at the last sync (cents).
    balance: integer("balance"),
    balanceUpdatedAt: timestamp("balance_updated_at", { withTimezone: true }),
    createdAt,
  },
  (t) => [
    uniqueIndex("accounts_source_external_id_uq").on(t.source, t.externalId),
    check(
      "accounts_card_days_ck",
      sql`(${t.type} = 'checking' AND ${t.closingDay} IS NULL AND ${t.dueDay} IS NULL)
        OR (${t.type} = 'credit' AND ${t.closingDay} BETWEEN 1 AND 31 AND ${t.dueDay} BETWEEN 1 AND 31)`,
    ),
  ],
);

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  color: text("color").notNull(),
  createdAt,
});

export const bills = pgTable(
  "bills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    // Calendar dates in America/Sao_Paulo, stored without time.
    closeDate: date("close_date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    // Cents. Positive = amount owed.
    totalAmount: integer("total_amount").notNull(),
    createdAt,
  },
  (t) => [uniqueIndex("bills_account_due_date_uq").on(t.accountId, t.dueDate)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    // Calendar date in America/Sao_Paulo. For installments: purchase date + (n - 1) months.
    date: date("date", { mode: "string" }).notNull(),
    // Cents. Negative = outflow, positive = inflow.
    amount: integer("amount").notNull(),
    description: text("description").notNull(),
    normalizedDescription: text("normalized_description").notNull(),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    // Card purchases: the bill this transaction belongs to.
    billId: uuid("bill_id").references(() => bills.id, { onDelete: "set null" }),
    // Checking outflows: the bill this payment pays (also marked isTransfer).
    paymentForBillId: uuid("payment_for_bill_id").references(() => bills.id, { onDelete: "set null" }),
    installmentNumber: integer("installment_number"),
    installmentTotal: integer("installment_total"),
    // Transfers between own accounts and bill payments: excluded from income/expense totals.
    isTransfer: boolean("is_transfer").notNull().default(false),
    // Open Finance card purchases not yet posted (until the bill closes). Replaced or
    // removed by later syncs when the bank posts them.
    isPending: boolean("is_pending").notNull().default(false),
    source: transactionSourceEnum("source").notNull(),
    createdAt,
  },
  (t) => [
    uniqueIndex("transactions_account_external_id_uq").on(t.accountId, t.externalId),
    index("transactions_date_idx").on(t.date),
    index("transactions_account_date_idx").on(t.accountId, t.date),
    index("transactions_category_idx").on(t.categoryId),
    index("transactions_bill_idx").on(t.billId),
    index("transactions_payment_for_bill_idx").on(t.paymentForBillId),
  ],
);

export const categoryRules = pgTable(
  "category_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchType: ruleMatchTypeEnum("match_type").notNull(),
    pattern: text("pattern").notNull(),
    action: ruleActionEnum("action").notNull().default("categorize"),
    // Required for "categorize", absent for "transfer".
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "cascade" }),
    // Higher wins; ties broken by oldest first.
    priority: integer("priority").notNull().default(0),
    createdAt,
  },
  (t) => [
    index("category_rules_priority_idx").on(t.priority),
    check(
      "category_rules_action_ck",
      sql`(${t.action} = 'categorize' AND ${t.categoryId} IS NOT NULL) OR (${t.action} = 'transfer' AND ${t.categoryId} IS NULL)`,
    ),
  ],
);

export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Bill = typeof bills.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type CategoryRule = typeof categoryRules.$inferSelect;
