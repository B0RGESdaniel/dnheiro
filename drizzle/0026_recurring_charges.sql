CREATE TYPE "public"."recurring_kind" AS ENUM('bill', 'subscription', 'membership', 'other');--> statement-breakpoint
CREATE TABLE "recurring_charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recurring_expense_id" uuid NOT NULL,
	"match_type" "rule_match_type" NOT NULL,
	"pattern" text NOT NULL,
	"expected_amount" integer NOT NULL,
	"tolerance_pct" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_charges_values_ck" CHECK ("recurring_charges"."expected_amount" > 0 AND "recurring_charges"."tolerance_pct" BETWEEN 0 AND 100)
);
--> statement-breakpoint
ALTER TABLE "recurring_expenses" DROP CONSTRAINT "recurring_expenses_schedule_ck";--> statement-breakpoint
DROP INDEX "transactions_recurring_period_uq";--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD COLUMN "kind" "recurring_kind" DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "recurring_charge_id" uuid;--> statement-breakpoint
ALTER TABLE "recurring_charges" ADD CONSTRAINT "recurring_charges_recurring_expense_id_recurring_expenses_id_fk" FOREIGN KEY ("recurring_expense_id") REFERENCES "public"."recurring_expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurring_charges_expense_idx" ON "recurring_charges" USING btree ("recurring_expense_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_charge_id_recurring_charges_id_fk" FOREIGN KEY ("recurring_charge_id") REFERENCES "public"."recurring_charges"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Each existing recurring item becomes one charge, with its pattern and amount; its occurrences point to it.
INSERT INTO "recurring_charges" ("recurring_expense_id", "match_type", "pattern", "expected_amount", "tolerance_pct", "created_at")
  SELECT "id", "match_type", "pattern", "expected_amount", "tolerance_pct", "created_at" FROM "recurring_expenses";--> statement-breakpoint
UPDATE "transactions" SET "recurring_charge_id" = c."id"
  FROM "recurring_charges" c WHERE c."recurring_expense_id" = "transactions"."recurring_expense_id";--> statement-breakpoint
-- The recurring items so far are all subscriptions (outflows).
UPDATE "recurring_expenses" SET "kind" = 'subscription' WHERE "direction" = 'out';--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_recurring_period_uq" ON "transactions" USING btree ("recurring_charge_id","recurring_period") WHERE "transactions"."recurring_charge_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_schedule_ck" CHECK ("recurring_expenses"."day" BETWEEN 1 AND 31 AND "recurring_expenses"."window_days" BETWEEN 0 AND 15
        AND (("recurring_expenses"."cadence" = 'monthly' AND "recurring_expenses"."month" IS NULL) OR ("recurring_expenses"."cadence" = 'yearly' AND "recurring_expenses"."month" BETWEEN 1 AND 12)));