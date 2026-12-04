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
export const ruleActionEnum = pgEnum("rule_action", ["categorize", "transfer", "income"]);
// regular: spending and refunds (with a category); income: money earned (no category);
// transfer: between own accounts and bill payments. Only regular counts as spending, only income as income.
export const transactionKindEnum = pgEnum("transaction_kind", ["regular", "income", "transfer"]);
export const recurringCadenceEnum = pgEnum("recurring_cadence", ["monthly", "yearly"]);
export const recurringDirectionEnum = pgEnum("recurring_direction", ["out", "in"]);
export const goalProgressModeEnum = pgEnum("goal_progress_mode", ["target_date", "monthly"]);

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
    // Open Finance accounts: balance reported by the bank at the last sync (cents). Cards: what is
    // owed, negative (the bank's used limit, future installments included).
    balance: integer("balance"),
    balanceUpdatedAt: timestamp("balance_updated_at", { withTimezone: true }),
    // Open Finance accounts: when Meu Pluggy last collected the bank's data (the item's
    // lastUpdatedAt), as of our last sync. Syncing never brings anything newer than this.
    providerUpdatedAt: timestamp("provider_updated_at", { withTimezone: true }),
    // Brokerage cash and the like: the balance counts in Investimentos instead of Contas.
    countsAsInvestment: boolean("counts_as_investment").notNull().default(false),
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

// A group gathers categories in the Categorias list (a category is in one group at most). It is not a
// category: no transactions, rules or color. Its budget is the sum of its categories' budgets plus
// its own unassigned budget (`budget_lines`).
export const categoryGroups = pgTable("category_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  position: integer("position").notNull().default(0),
  createdAt,
});

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    color: text("color").notNull(),
    // Null = ungrouped. Deleting the group ungroups its categories.
    groupId: uuid("group_id").references(() => categoryGroups.id, { onDelete: "set null" }),
    // Out of spending, income and the budget (e.g. money moved to investments by hand).
    excluded: boolean("excluded").notNull().default(false),
    createdAt,
  },
  (t) => [
    index("categories_group_idx").on(t.groupId),
  ],
);

// Groups transactions across categories (a side job, a trip); a transaction belongs to at most one.
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    color: text("color").notNull(),
    // Completed ("Concluir"): kept with its transactions, out of the pickers, the forecast and Revisão.
    completedOn: date("completed_on", { mode: "string" }),
    // Optional review rule: transactions without a project that match (same syntax as category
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
    // Only this account's transactions count, when set.
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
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
    // Cents, positive (occurrences are outflows).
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
    // Checking outflows: the bill this payment pays (also of kind transfer).
    paymentForBillId: uuid("payment_for_bill_id").references(() => bills.id, { onDelete: "set null" }),
    installmentNumber: integer("installment_number"),
    installmentTotal: integer("installment_total"),
    // Set by rules, automatic links and by hand. An inflow no rule decides arrives as regular.
    kind: transactionKindEnum("kind").notNull().default("regular"),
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
    source: transactionSourceEnum("source").notNull(),
    // Seen in Revisão: null = new, waiting to be classified or confirmed. Set by Revisão and
    // by any manual edit of the category or the kind.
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
    // One occurrence per charge and period of a recurring item.
    uniqueIndex("transactions_recurring_period_uq")
      .on(t.recurringChargeId, t.recurringPeriod)
      .where(sql`${t.recurringChargeId} IS NOT NULL`),
    // Income has no category (a null category never breaks it, so ON DELETE SET NULL is safe).
    check("transactions_income_category_ck", sql`${t.kind} <> 'income' OR ${t.categoryId} IS NULL`),
  ],
);

export const categoryRules = pgTable(
  "category_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchType: ruleMatchTypeEnum("match_type").notNull(),
    pattern: text("pattern").notNull(),
    action: ruleActionEnum("action").notNull().default("categorize"),
    // Required for "categorize", absent for "transfer" and "income".
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "cascade" }),
    // Higher wins; ties broken by oldest first.
    priority: integer("priority").notNull().default(0),
    createdAt,
  },
  (t) => [
    index("category_rules_priority_idx").on(t.priority),
    check(
      "category_rules_action_ck",
      sql`(${t.action} = 'categorize' AND ${t.categoryId} IS NOT NULL) OR (${t.action} IN ('transfer', 'income') AND ${t.categoryId} IS NULL)`,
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
  // Set once the user allocated it to a goal or chose to leave it without one; until then a holding
  // with money shows as new in Metas.
  goalReviewedAt: timestamp("goal_reviewed_at", { withTimezone: true }),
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

// Each account's balance per São Paulo day, taken on sync (the last sync of the day wins); cards
// negative. With investment_snapshots it is the net worth history, which starts at the first
// snapshot: nothing is estimated.
export const accountSnapshots = pgTable(
  "account_snapshots",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    // Cents.
    balance: integer("balance").notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.date] })],
)

// Spending caps per category, inside the Livre. A line with no month is the default, valid every
// month; a line for a month overrides the default of its category in that month only.
export const budgetLines = pgTable(
  "budget_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // YYYY-MM, or null for the default.
    month: text("month"),
    // A category's budget (its recurring items and installments inside), or a group's unassigned
    // budget: exactly one of the two.
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => categoryGroups.id, { onDelete: "cascade" }),
    // Cents.
    amount: integer("amount").notNull(),
    createdAt,
  },
  (t) => [
    // With the owner check, one line per (month, category) and per (month, group); the default's null month included.
    unique("budget_lines_key_uq").on(t.month, t.categoryId, t.groupId).nullsNotDistinct(),
    check("budget_lines_values_ck", sql`${t.amount} >= 0 AND (${t.month} IS NULL OR ${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')`),
    check("budget_lines_owner_ck", sql`(${t.categoryId} IS NULL) <> (${t.groupId} IS NULL)`),
  ],
);

// A goal (meta): money set aside for something, with a target amount. Its state is derived: archived
// when archived; ready to spend when saved >= target, or when it was once reached and
// reactivateOnDip is off; otherwise active.
export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    color: text("color").notNull(),
    // Cents.
    targetAmount: integer("target_amount").notNull(),
    // YYYY-MM to reach it by: required with target_date, optional with monthly.
    targetMonth: text("target_month"),
    // target_date: the app says how much per month; monthly: the owner sets it, the app says when it arrives.
    progressMode: goalProgressModeEnum("progress_mode").notNull(),
    // Cents per month, with monthly.
    monthlyAmount: integer("monthly_amount"),
    // Back to active when saved drops below the target after it was reached.
    reactivateOnDip: boolean("reactivate_on_dip").notNull().default(false),
    // The first time saved reached the target (on sync and in the actions that change it).
    reachedAt: timestamp("reached_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt,
  },
  (t) => [
    check(
      "goals_values_ck",
      sql`${t.targetAmount} > 0
        AND (${t.targetMonth} IS NULL OR ${t.targetMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
        AND (${t.progressMode} <> 'target_date' OR ${t.targetMonth} IS NOT NULL)
        AND (${t.progressMode} <> 'monthly' OR ${t.monthlyAmount} > 0)`,
    ),
  ],
);

// Where a goal's money is: a whole holding (follows its real balance, yield included) or a fixed part
// of one. A whole holding belongs to one goal only; the parts of a holding never add up to more than
// its balance (checked in the action).
export const goalAllocations = pgTable(
  "goal_allocations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    investmentId: uuid("investment_id")
      .notNull()
      .references(() => investments.id, { onDelete: "cascade" }),
    // Cents; null = the whole holding.
    amount: integer("amount"),
    createdAt,
  },
  (t) => [
    unique("goal_allocations_goal_investment_uq").on(t.goalId, t.investmentId),
    uniqueIndex("goal_allocations_whole_uq").on(t.investmentId).where(sql`${t.amount} IS NULL`),
    check("goal_allocations_amount_ck", sql`${t.amount} IS NULL OR ${t.amount} >= 0`),
  ],
);

// Spending paid by a goal: out of the category's budget. With a whole holding it is "a resgatar"
// until sells of the goal's holdings (or "Já resgatei") cover it; with parts only, it lowered one
// part at once (recorded here to give it back when the assignment is removed).
export const goalSpending = pgTable("goal_spending", {
  transactionId: uuid("transaction_id")
    .primaryKey()
    .references(() => transactions.id, { onDelete: "cascade" }),
  goalId: uuid("goal_id")
    .notNull()
    .references(() => goals.id, { onDelete: "cascade" }),
  // Cents marked as withdrawn by hand ("Já resgatei"), for withdrawals Pluggy never reported.
  withdrawn: integer("withdrawn").notNull().default(0),
  reducedAllocationId: uuid("reduced_allocation_id").references(() => goalAllocations.id, { onDelete: "set null" }),
  // Cents taken from that part.
  reducedAmount: integer("reduced_amount"),
  createdAt,
});

// "This transaction is not part of that project": its review rule never asks about it again.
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

// "Dividir": an expense others pay back (split, refund or chargeback, derived). Only my part counts
// as spending, on the expense's date; the inflows linked to it are settlements, never income.
export const splits = pgTable(
  "splits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    transactionId: uuid("transaction_id")
      .notNull()
      .unique()
      .references(() => transactions.id, { onDelete: "cascade" }),
    // Cents, positive: what comes back.
    expectedBack: integer("expected_back").notNull(),
    // How it was split, to reopen the helper; the expected amount stays editable.
    people: integer("people"),
    includesMe: boolean("includes_me").notNull().default(true),
    // Closed with a balance left: nothing more comes back, my part is the total minus what came.
    closedAt: date("closed_at", { mode: "string" }),
    createdAt,
  },
  (t) => [check("splits_expected_back_ck", sql`${t.expectedBack} > 0`)],
);

// An inflow paying back a split, for part of it or all of it (the rest of the inflow is income).
// One inflow may pay back several splits.
export const splitSettlements = pgTable(
  "split_settlements",
  {
    splitId: uuid("split_id")
      .notNull()
      .references(() => splits.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    // Cents, positive.
    amount: integer("amount").notNull(),
    createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.splitId, t.transactionId] }),
    index("split_settlements_transaction_idx").on(t.transactionId),
    check("split_settlements_amount_ck", sql`${t.amount} > 0`),
  ],
);

// "This inflow is not a settlement of that split": the review never asks again.
export const splitRejections = pgTable(
  "split_rejections",
  {
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    splitId: uuid("split_id")
      .notNull()
      .references(() => splits.id, { onDelete: "cascade" }),
    createdAt,
  },
  (t) => [primaryKey({ columns: [t.transactionId, t.splitId] })],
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
export type AccountSnapshot = typeof accountSnapshots.$inferSelect;
export type RecurringExpense = typeof recurringExpenses.$inferSelect;
export type NewRecurringExpense = typeof recurringExpenses.$inferInsert;
export type RecurringCharge = typeof recurringCharges.$inferSelect;
export type BudgetLineRow = typeof budgetLines.$inferSelect;
export type Goal = typeof goals.$inferSelect;
