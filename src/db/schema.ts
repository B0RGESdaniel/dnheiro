import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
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
export const recurringCadenceEnum = pgEnum("recurring_cadence", ["monthly", "yearly"]);
export const recurringDirectionEnum = pgEnum("recurring_direction", ["out", "in"]);
// What kind of commitment a recurring item is (a bill, a subscription, a membership), to group the Fixos.
export const recurringKindEnum = pgEnum("recurring_kind", ["bill", "subscription", "membership", "other"]);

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
    // Shown as a dot beside the name, to tell accounts apart at a glance.
    color: text("color").notNull().default("#71717a"),
    // Credit cards only: day of month the bill closes / is due. Used to prefill bills on import.
    closingDay: integer("closing_day"),
    dueDay: integer("due_day"),
    // Open Finance accounts: balance reported by the bank at the last sync (cents).
    balance: integer("balance"),
    balanceUpdatedAt: timestamp("balance_updated_at", { withTimezone: true }),
    // Open Finance accounts: when Meu Pluggy last collected the bank's data (the item's
    // lastUpdatedAt), as of our last sync. Syncing never brings anything newer than this.
    providerUpdatedAt: timestamp("provider_updated_at", { withTimezone: true }),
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

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    color: text("color").notNull(),
    // Subcategory of a top-level category (one level only, checked on save). Totals and caps roll
    // subcategories up into the parent; a parent with subcategories can't be deleted.
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, { onDelete: "restrict" }),
    createdAt,
  },
  (t) => [
    index("categories_parent_idx").on(t.parentId),
    check("categories_parent_ck", sql`${t.parentId} <> ${t.id}`),
  ],
);

// Groups transactions across categories (a side job, a trip); a transaction belongs to at most one.
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    color: text("color").notNull(),
    // Completed ("Concluir"): kept with its transactions, out of the pickers, the forecast and the Inbox.
    completedOn: date("completed_on", { mode: "string" }),
    // Optional Inbox rule: transactions without a project that match (same syntax as category
    // rules), from matchSince on, are asked about. Never assigned automatically.
    matchType: ruleMatchTypeEnum("match_type"),
    pattern: text("pattern"),
    // Which sign of transaction is asked about; null = both.
    matchDirection: recurringDirectionEnum("match_direction"),
    matchSince: date("match_since", { mode: "string" }),
    createdAt,
  },
  (t) => [
    check(
      "projects_rule_ck",
      sql`(${t.matchType} IS NULL AND ${t.pattern} IS NULL AND ${t.matchDirection} IS NULL AND ${t.matchSince} IS NULL)
        OR (${t.matchType} IS NOT NULL AND ${t.pattern} IS NOT NULL AND ${t.matchSince} IS NOT NULL)`,
    ),
  ],
);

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

// Recurring expenses (bills, subscriptions) and income (salary): a schedule with one or more
// charges. A transaction is an occurrence of a charge when it matches the charge's pattern
// (same syntax as category rules) and amount, near the expected date; at most one per charge
// and period (YYYY-MM, or YYYY for yearly ones).
export const recurringExpenses = pgTable(
  "recurring_expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    kind: recurringKindEnum("kind").notNull().default("other"),
    // Only this account's transactions count, when set.
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
    // Outflow (expense) or inflow (income): which sign of transaction can be an occurrence.
    direction: recurringDirectionEnum("direction").notNull().default("out"),
    cadence: recurringCadenceEnum("cadence").notNull(),
    // Expected day; clamped to the month's length (31 → 30/28).
    day: integer("day").notNull(),
    // Yearly only: expected month (1–12).
    month: integer("month"),
    // Days around the expected date that still count as on time.
    windowDays: integer("window_days").notNull().default(2),
    // Applied to linked transactions that have no category.
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    // First period considered (calendar date; its period is the first one).
    startDate: date("start_date", { mode: "string" }).notNull(),
    // Cancelled: no new occurrences expected from this date on.
    endedAt: date("ended_at", { mode: "string" }),
    createdAt,
  },
  (t) => [
    check(
      "recurring_expenses_schedule_ck",
      sql`${t.day} BETWEEN 1 AND 31 AND ${t.windowDays} BETWEEN 0 AND 15
        AND ((${t.cadence} = 'monthly' AND ${t.month} IS NULL) OR (${t.cadence} = 'yearly' AND ${t.month} BETWEEN 1 AND 12))`,
    ),
  ],
);

// One expected charge of a recurring item (e.g. a subscription billed as the price plus a separate tax).
export const recurringCharges = pgTable(
  "recurring_charges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recurringExpenseId: uuid("recurring_expense_id")
      .notNull()
      .references(() => recurringExpenses.id, { onDelete: "cascade" }),
    matchType: ruleMatchTypeEnum("match_type").notNull(),
    pattern: text("pattern").notNull(),
    // Cents, positive whatever the direction.
    expectedAmount: integer("expected_amount").notNull(),
    // Accepted deviation from expectedAmount, in percent (0 = exact).
    tolerancePct: integer("tolerance_pct").notNull().default(0),
    createdAt,
  },
  (t) => [
    index("recurring_charges_expense_idx").on(t.recurringExpenseId),
    check("recurring_charges_values_ck", sql`${t.expectedAmount} > 0 AND ${t.tolerancePct} BETWEEN 0 AND 100`),
  ],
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
    // Set by hand only; independent of the category.
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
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
    // Occurrence of a recurring item's charge, and the period it pays (YYYY-MM or YYYY). The link is
    // the charge id (the item id is kept beside it): a period left behind by ON DELETE SET NULL means nothing.
    recurringExpenseId: uuid("recurring_expense_id").references(() => recurringExpenses.id, { onDelete: "set null" }),
    recurringChargeId: uuid("recurring_charge_id").references(() => recurringCharges.id, { onDelete: "set null" }),
    recurringPeriod: text("recurring_period"),
    // Own-account transfers detected automatically: the other leg (set on both sides).
    transferPeerId: uuid("transfer_peer_id").references((): AnyPgColumn => transactions.id, { onDelete: "set null" }),
    // Set by hand: an expense paid with a fund's money (the trip's flight, a repair from the emergency
    // fund). Still in its category and tag, out of the month's spending and of what was saved.
    paidByFundId: uuid("paid_by_fund_id").references((): AnyPgColumn => reserves.id, { onDelete: "set null" }),
    source: transactionSourceEnum("source").notNull(),
    // Seen in the Inbox: null = new, waiting to be classified or confirmed. Set by the Inbox and
    // by any manual edit of the category or the transfer flag.
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt,
  },
  (t) => [
    uniqueIndex("transactions_account_external_id_uq").on(t.accountId, t.externalId),
    index("transactions_unreviewed_idx").on(t.date).where(sql`${t.reviewedAt} IS NULL`),
    index("transactions_date_idx").on(t.date),
    index("transactions_account_date_idx").on(t.accountId, t.date),
    index("transactions_category_idx").on(t.categoryId),
    index("transactions_project_idx").on(t.projectId),
    index("transactions_bill_idx").on(t.billId),
    index("transactions_payment_for_bill_idx").on(t.paymentForBillId),
    index("transactions_paid_by_fund_idx").on(t.paidByFundId).where(sql`${t.paidByFundId} IS NOT NULL`),
    // One occurrence per charge and period of a recurring item.
    uniqueIndex("transactions_recurring_period_uq")
      .on(t.recurringChargeId, t.recurringPeriod)
      .where(sql`${t.recurringChargeId} IS NOT NULL`),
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

// "This transaction is not an occurrence of that fixed expense": matching never proposes it again.
export const recurringRejections = pgTable(
  "recurring_rejections",
  {
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    recurringExpenseId: uuid("recurring_expense_id")
      .notNull()
      .references(() => recurringExpenses.id, { onDelete: "cascade" }),
    createdAt,
  },
  (t) => [primaryKey({ columns: [t.transactionId, t.recurringExpenseId] })],
);

// "No occurrence in this period, and that's fine": the period is neither linked nor reported missing.
export const recurringSkips = pgTable(
  "recurring_skips",
  {
    recurringExpenseId: uuid("recurring_expense_id")
      .notNull()
      .references(() => recurringExpenses.id, { onDelete: "cascade" }),
    period: text("period").notNull(),
    createdAt,
  },
  (t) => [primaryKey({ columns: [t.recurringExpenseId, t.period] })],
);

// "These two are not a transfer between my accounts": detection never pairs them again.
export const transferRejections = pgTable(
  "transfer_rejections",
  {
    outflowId: uuid("outflow_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    inflowId: uuid("inflow_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    createdAt,
  },
  (t) => [primaryKey({ columns: [t.outflowId, t.inflowId] })],
);

// Open Finance investments, overwritten on every sync (Pluggy only reports current values).
// Fully withdrawn ones are kept with their status, so they don't reappear as new.
export const investments = pgTable("investments", {
  id: uuid("id").primaryKey().defaultRandom(),
  externalId: text("external_id").notNull().unique(),
  name: text("name").notNull(),
  // Pluggy's InvestmentType / subtype / status, e.g. FIXED_INCOME / CDB / ACTIVE.
  type: text("type").notNull(),
  subtype: text("subtype"),
  status: text("status"),
  issuer: text("issuer"),
  // Where it's held (the broker or bank), as Pluggy names it.
  institution: text("institution"),
  // Cents. Net of taxes: what a withdrawal would yield today.
  balance: integer("balance").notNull(),
  // Cents. What can be withdrawn right now (zero when locked until maturity).
  withdrawable: integer("withdrawable"),
  // Cents, before taxes.
  grossAmount: integer("gross_amount"),
  // Cents. Amount originally invested (usually fixed income only).
  investedAmount: integer("invested_amount"),
  dueDate: date("due_date", { mode: "string" }),
  // Fixed income: no withdrawal before this day.
  gracePeriodDate: date("grace_period_date", { mode: "string" }),
  // Typed by the user ("D+30"); replaces the liquidity derived from the fields above. Never synced.
  liquidityOverride: text("liquidity_override"),
  // e.g. 115 with rateType CDI = 115% do CDI.
  rate: doublePrecision("rate"),
  rateType: text("rate_type"),
  // The fund the whole holding belongs to. New holdings fall into the default fund (Investimentos)
  // with fundConfirmedAt null, and are asked about until the user confirms or moves them.
  fundId: uuid("fund_id").references((): AnyPgColumn => reserves.id, { onDelete: "set null" }),
  fundConfirmedAt: timestamp("fund_confirmed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  createdAt,
});

// Each holding's balance per São Paulo day, taken on sync (the last sync of the day wins). Keyed
// by the provider's id, not the investments row, so history survives a holding leaving Pluggy.
export const investmentSnapshots = pgTable(
  "investment_snapshots",
  {
    investmentExternalId: text("investment_external_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    // Cents, net of taxes.
    balance: integer("balance").notNull(),
    investedAmount: integer("invested_amount"),
  },
  (t) => [primaryKey({ columns: [t.investmentExternalId, t.date] })],
);

// A holding's movements as Pluggy reports them: buys, sells, income paid out (FII dividends), taxes.
export const investmentMovements = pgTable(
  "investment_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    externalId: text("external_id").notNull().unique(),
    investmentExternalId: text("investment_external_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    // Pluggy's type (BUY, SELL, INTEREST, TAX, TRANSFER, …) and direction (CREDIT adds to the holding).
    type: text("type"),
    movementType: text("movement_type").notNull(),
    // Cents, positive.
    amount: integer("amount").notNull(),
    description: text("description"),
    createdAt,
  },
  (t) => [index("investment_movements_investment_idx").on(t.investmentExternalId, t.date)],
);

// One row per São Paulo day, taken on sync (the last sync of the day wins). Net worth =
// cash + investments − cardDebt. History starts at the first snapshot; nothing is estimated.
export const netWorthSnapshots = pgTable("net_worth_snapshots", {
  date: date("date", { mode: "string" }).primaryKey(),
  // Cents. Open Finance checking balances.
  cash: integer("cash").notNull(),
  investments: integer("investments").notNull(),
  // Cents, positive: unpaid bills plus the open bill of every card.
  cardDebt: integer("card_debt").notNull(),
  takenAt: timestamp("taken_at", { withTimezone: true }).notNull(),
});

// Spending caps per category, inside the Livre. A line with no month is the default, valid every
// month; a line for a month overrides the default of its category in that month only.
export const budgetLines = pgTable(
  "budget_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // YYYY-MM, or null for the default.
    month: text("month"),
    // A cap measures the category's day-to-day net in the month (categories are neutral):
    // installments inside, recurring items out (they're in Fixos).
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    // Cents.
    amount: integer("amount").notNull(),
    createdAt,
  },
  (t) => [
    unique("budget_lines_key_uq").on(t.month, t.categoryId).nullsNotDistinct(),
    check("budget_lines_values_ck", sql`${t.amount} >= 0 AND (${t.month} IS NULL OR ${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')`),
  ],
);

// The day-to-day spending target: what the month can set aside is what is left after the fixed
// items and it. A line with no month is the default; a month's line overrides it in that month.
export const spendingTargets = pgTable(
  "spending_targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // YYYY-MM, or null for the default.
    month: text("month"),
    // Cents.
    amount: integer("amount").notNull(),
    createdAt,
  },
  (t) => [
    unique("spending_targets_month_uq").on(t.month).nullsNotDistinct(),
    check("spending_targets_values_ck", sql`${t.amount} >= 0 AND (${t.month} IS NULL OR ${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')`),
  ],
);

// A fund: money with one purpose (Emergência, a trip, Investimentos). What is in it is the balance of
// the holdings that belong to it. Its monthly amount follows the target: target + deadline = what's
// missing over the months left; target only = `monthly_amount` until reached; no target = `monthly_amount`.
export const reserves = pgTable(
  "reserves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    color: text("color").notNull(),
    // Cents: the final target; null = no target (Investimentos).
    targetAmount: integer("target_amount"),
    // YYYY-MM to reach it by; null = no deadline.
    targetMonth: text("target_month"),
    // Cents to set aside each month, for a fund without a deadline (a deadline fund calculates its own).
    monthlyAmount: integer("monthly_amount").notNull().default(0),
    // Place in line for what the month can set aside: lower first. New funds go last.
    priority: integer("priority").notNull().default(0),
    // Where new holdings fall until the user decides (one fund only).
    isDefault: boolean("is_default").notNull().default(false),
    createdAt,
  },
  (t) => [
    check(
      "reserves_values_ck",
      sql`(${t.targetAmount} IS NULL OR ${t.targetAmount} > 0) AND ${t.monthlyAmount} >= 0
        AND (${t.targetMonth} IS NULL OR (${t.targetAmount} IS NOT NULL AND ${t.targetMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'))`,
    ),
    uniqueIndex("reserves_one_default_uq").on(t.isDefault).where(sql`${t.isDefault}`),
  ],
);

// "This transaction is not part of that project": its Inbox rule never asks about it again.
export const projectRejections = pgTable(
  "project_rejections",
  {
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    createdAt,
  },
  (t) => [primaryKey({ columns: [t.transactionId, t.projectId] })],
);

// Money someone owes me (direction "in") or I owe someone ("out"). Paid down by payments; the
// balance is derived. Matching transactions are asked about in the Inbox, never linked alone.
export const debts = pgTable(
  "debts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    direction: recurringDirectionEnum("direction").notNull(),
    name: text("name").notNull(),
    // Cents, positive.
    amount: integer("amount").notNull(),
    // Optional: the person's name in the description (same syntax as category rules). Without
    // it only transactions of exactly the remaining balance are asked about.
    matchType: ruleMatchTypeEnum("match_type"),
    pattern: text("pattern"),
    dueDate: date("due_date", { mode: "string" }),
    // Transactions before this date are never asked about.
    startDate: date("start_date", { mode: "string" }).notNull(),
    // Closed by hand with a balance left (forgiven, given up).
    closedAt: date("closed_at", { mode: "string" }),
    // Split ("Dividir"): an expense others pay back. Its amount is what is expected back; only my
    // part counts as spending, and its payments are settlements (neither income nor spending).
    split: boolean("split").notNull().default(false),
    // The split expense. Kept as a plain receivable if the transaction goes away.
    sourceTransactionId: uuid("source_transaction_id")
      .unique()
      .references(() => transactions.id, { onDelete: "set null" }),
    // How it was split, to reopen the helper; the expected amount stays editable.
    people: integer("people"),
    includesMe: boolean("includes_me"),
    createdAt,
  },
  (t) => [
    check(
      "debts_values_ck",
      sql`${t.amount} > 0 AND ((${t.matchType} IS NULL) = (${t.pattern} IS NULL))`,
    ),
  ],
);

// A payment toward a debt: a linked transaction, or by hand (cash) when transactionId is null.
export const debtPayments = pgTable(
  "debt_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    debtId: uuid("debt_id")
      .notNull()
      .references(() => debts.id, { onDelete: "cascade" }),
    // A transaction pays a debt once. A plain debt takes it whole; splits may share one inflow,
    // each taking part of it (the rest of it is income).
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "cascade" }),
    // Cents, positive.
    amount: integer("amount").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    createdAt,
  },
  (t) => [
    index("debt_payments_debt_idx").on(t.debtId),
    uniqueIndex("debt_payments_debt_transaction_uq").on(t.debtId, t.transactionId),
    index("debt_payments_transaction_idx").on(t.transactionId),
    check("debt_payments_amount_ck", sql`${t.amount} > 0`),
  ],
);

// "This transaction is not a payment of that debt": the Inbox never asks again.
export const debtRejections = pgTable(
  "debt_rejections",
  {
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    debtId: uuid("debt_id")
      .notNull()
      .references(() => debts.id, { onDelete: "cascade" }),
    createdAt,
  },
  (t) => [primaryKey({ columns: [t.transactionId, t.debtId] })],
);

export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Bill = typeof bills.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type CategoryRule = typeof categoryRules.$inferSelect;
export type Investment = typeof investments.$inferSelect;
export type NewInvestment = typeof investments.$inferInsert;
export type NetWorthSnapshot = typeof netWorthSnapshots.$inferSelect;
export type RecurringExpense = typeof recurringExpenses.$inferSelect;
export type NewRecurringExpense = typeof recurringExpenses.$inferInsert;
export type RecurringCharge = typeof recurringCharges.$inferSelect;
export type BudgetLineRow = typeof budgetLines.$inferSelect;
export type Reserve = typeof reserves.$inferSelect;

// A planned expense: money expected to go out in a month (a flight, the lodging). The table keeps
// its first name, from when it held planned income.
export const plannedEntries = pgTable(
  "planned_incomes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // YYYY-MM.
    month: text("month").notNull(),
    name: text("name").notNull(),
    // Cents, positive.
    amount: integer("amount").notNull(),
    // Planned expenses (a flight, the lodging): optional day inside the month, category and tag. Linking
    // the real transaction takes the entry out of the plan.
    date: date("date", { mode: "string" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    transactionId: uuid("transaction_id")
      .unique()
      .references(() => transactions.id, { onDelete: "set null" }),
    createdAt,
  },
  (t) => [
    check("planned_incomes_date_ck", sql`${t.date} IS NULL OR to_char(${t.date}, 'YYYY-MM') = ${t.month}`),
    check("planned_incomes_values_ck", sql`${t.amount} > 0 AND ${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
  ],
);

// The payroll the expected income comes from (CLT): one row. The net salary, the vacation pay and
// the 13th are calculated from the gross; deposits in the category are the paychecks.
export const salarySettings = pgTable(
  "salary_settings",
  {
    id: integer("id").primaryKey().default(1),
    // Cents, monthly gross salary.
    gross: integer("gross").notNull(),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("salary_settings_ck", sql`${t.id} = 1 AND ${t.gross} > 0`)],
);

// A vacation period: paid ahead (with the 13th's first installment when advanced), its days
// discounted from the salary of the months it falls in.
export const vacations = pgTable(
  "vacations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    startDate: date("start_date", { mode: "string" }).notNull().unique(),
    days: integer("days").notNull(),
    // Cents, the 13th's first installment paid with it; null when not advanced.
    thirteenthAdvance: integer("thirteenth_advance"),
    createdAt,
  },
  (t) => [
    check("vacations_values_ck", sql`${t.days} BETWEEN 1 AND 30 AND (${t.thirteenthAdvance} IS NULL OR ${t.thirteenthAdvance} > 0)`),
  ],
);

export type SalarySettings = typeof salarySettings.$inferSelect;
export type VacationRow = typeof vacations.$inferSelect;
