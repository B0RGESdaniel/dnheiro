CREATE TYPE "public"."goal_progress_mode" AS ENUM('target_date', 'monthly');--> statement-breakpoint
CREATE TABLE "goal_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goal_id" uuid NOT NULL,
	"investment_id" uuid NOT NULL,
	"amount" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_allocations_goal_investment_uq" UNIQUE("goal_id","investment_id"),
	CONSTRAINT "goal_allocations_amount_ck" CHECK ("goal_allocations"."amount" IS NULL OR "goal_allocations"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "goal_spending" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"goal_id" uuid NOT NULL,
	"withdrawn" integer DEFAULT 0 NOT NULL,
	"reduced_allocation_id" uuid,
	"reduced_amount" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"target_amount" integer NOT NULL,
	"target_month" text,
	"progress_mode" "goal_progress_mode" NOT NULL,
	"monthly_amount" integer,
	"reactivate_on_dip" boolean DEFAULT false NOT NULL,
	"reached_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goals_name_unique" UNIQUE("name"),
	CONSTRAINT "goals_values_ck" CHECK ("goals"."target_amount" > 0
        AND ("goals"."target_month" IS NULL OR "goals"."target_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
        AND ("goals"."progress_mode" <> 'target_date' OR "goals"."target_month" IS NOT NULL)
        AND ("goals"."progress_mode" <> 'monthly' OR "goals"."monthly_amount" > 0))
);
--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "goal_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "goal_allocations" ADD CONSTRAINT "goal_allocations_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_allocations" ADD CONSTRAINT "goal_allocations_investment_id_investments_id_fk" FOREIGN KEY ("investment_id") REFERENCES "public"."investments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_spending" ADD CONSTRAINT "goal_spending_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_spending" ADD CONSTRAINT "goal_spending_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_spending" ADD CONSTRAINT "goal_spending_reduced_allocation_id_goal_allocations_id_fk" FOREIGN KEY ("reduced_allocation_id") REFERENCES "public"."goal_allocations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "goal_allocations_whole_uq" ON "goal_allocations" USING btree ("investment_id") WHERE "goal_allocations"."amount" IS NULL;--> statement-breakpoint
-- Motivos -> goals (the default, Investimentos, doesn't become one). Emergência: monthly, R$ 200 (decided in phase 0).
INSERT INTO "goals" ("id", "name", "color", "target_amount", "target_month", "progress_mode", "monthly_amount", "created_at")
SELECT "id", "name", "color", "target_amount", "target_month",
  CASE WHEN "target_month" IS NOT NULL THEN 'target_date'::"goal_progress_mode" ELSE 'monthly'::"goal_progress_mode" END,
  CASE WHEN "target_month" IS NULL THEN 20000 END,
  "created_at"
FROM "reserves" WHERE NOT "is_default" AND "target_amount" IS NOT NULL;--> statement-breakpoint
-- Each holding of a motivo becomes a whole allocation of its goal.
INSERT INTO "goal_allocations" ("goal_id", "investment_id")
SELECT "fund_id", "id" FROM "investments" WHERE "fund_id" IN (SELECT "id" FROM "goals");--> statement-breakpoint
-- Holdings known today are not "new" in Metas.
UPDATE "investments" SET "goal_reviewed_at" = now();
