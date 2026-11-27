ALTER TABLE "reserves" DROP CONSTRAINT "reserves_values_ck";--> statement-breakpoint
ALTER TABLE "reserves" ALTER COLUMN "target_amount" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "fund_id" uuid;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "fund_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD COLUMN "date" date;--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD COLUMN "transaction_id" uuid;--> statement-breakpoint
ALTER TABLE "reserves" ADD COLUMN "is_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "paid_by_fund_id" uuid;--> statement-breakpoint
ALTER TABLE "investments" ADD CONSTRAINT "investments_fund_id_reserves_id_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."reserves"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD CONSTRAINT "planned_incomes_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD CONSTRAINT "planned_incomes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD CONSTRAINT "planned_incomes_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_paid_by_fund_id_reserves_id_fk" FOREIGN KEY ("paid_by_fund_id") REFERENCES "public"."reserves"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reserves_one_default_uq" ON "reserves" USING btree ("is_default") WHERE "reserves"."is_default";--> statement-breakpoint
CREATE INDEX "transactions_paid_by_fund_idx" ON "transactions" USING btree ("paid_by_fund_id") WHERE "transactions"."paid_by_fund_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD CONSTRAINT "planned_incomes_transaction_id_unique" UNIQUE("transaction_id");--> statement-breakpoint
ALTER TABLE "planned_incomes" ADD CONSTRAINT "planned_incomes_date_ck" CHECK ("planned_incomes"."date" IS NULL OR to_char("planned_incomes"."date", 'YYYY-MM') = "planned_incomes"."month");--> statement-breakpoint
ALTER TABLE "reserves" ADD CONSTRAINT "reserves_values_ck" CHECK (("reserves"."target_amount" IS NULL OR "reserves"."target_amount" > 0) AND "reserves"."saved_manual" >= 0
        AND ("reserves"."target_month" IS NULL OR ("reserves"."target_amount" IS NOT NULL AND "reserves"."target_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')));--> statement-breakpoint
-- Data: the default fund, and each holding moves whole into the fund it was allocated to (all
-- allocations are 100% today); the rest of the active holdings go to Investimentos. Both confirmed.
INSERT INTO "reserves" ("name", "color", "kind", "target_amount", "is_default") VALUES ('Investimentos', '#2563eb', 'goal', NULL, true);--> statement-breakpoint
UPDATE "reserves" SET "name" = 'Emergência' WHERE "kind" = 'emergency' AND "name" = 'Reserva de emergência';--> statement-breakpoint
UPDATE "investments" i SET "fund_id" = a."reserve_id", "fund_confirmed_at" = now() FROM "reserve_allocations" a WHERE a."investment_id" = i."id" AND a."share_bp" = 10000;--> statement-breakpoint
UPDATE "investments" SET "fund_id" = (SELECT "id" FROM "reserves" WHERE "is_default"), "fund_confirmed_at" = now() WHERE "fund_id" IS NULL AND "balance" > 0;
