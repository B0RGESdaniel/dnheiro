CREATE TYPE "public"."recurring_cadence" AS ENUM('monthly', 'yearly');--> statement-breakpoint
CREATE TABLE "recurring_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"match_type" "rule_match_type" NOT NULL,
	"pattern" text NOT NULL,
	"account_id" uuid,
	"expected_amount" integer NOT NULL,
	"tolerance_pct" integer DEFAULT 0 NOT NULL,
	"cadence" "recurring_cadence" NOT NULL,
	"day" integer NOT NULL,
	"month" integer,
	"window_days" integer DEFAULT 2 NOT NULL,
	"category_id" uuid,
	"start_date" date NOT NULL,
	"ended_at" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_expenses_schedule_ck" CHECK ("recurring_expenses"."day" BETWEEN 1 AND 31 AND "recurring_expenses"."window_days" BETWEEN 0 AND 15 AND "recurring_expenses"."tolerance_pct" BETWEEN 0 AND 100
        AND "recurring_expenses"."expected_amount" > 0
        AND (("recurring_expenses"."cadence" = 'monthly' AND "recurring_expenses"."month" IS NULL) OR ("recurring_expenses"."cadence" = 'yearly' AND "recurring_expenses"."month" BETWEEN 1 AND 12)))
);
--> statement-breakpoint
CREATE TABLE "recurring_rejections" (
	"transaction_id" uuid NOT NULL,
	"recurring_expense_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_rejections_transaction_id_recurring_expense_id_pk" PRIMARY KEY("transaction_id","recurring_expense_id")
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "recurring_expense_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "recurring_period" text;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rejections" ADD CONSTRAINT "recurring_rejections_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rejections" ADD CONSTRAINT "recurring_rejections_recurring_expense_id_recurring_expenses_id_fk" FOREIGN KEY ("recurring_expense_id") REFERENCES "public"."recurring_expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_expense_id_recurring_expenses_id_fk" FOREIGN KEY ("recurring_expense_id") REFERENCES "public"."recurring_expenses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_recurring_period_uq" ON "transactions" USING btree ("recurring_expense_id","recurring_period") WHERE "transactions"."recurring_expense_id" IS NOT NULL;