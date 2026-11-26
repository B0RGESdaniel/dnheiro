ALTER TABLE "debt_payments" DROP CONSTRAINT "debt_payments_transaction_id_unique";--> statement-breakpoint
ALTER TABLE "debts" ADD COLUMN "split" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "debts" ADD COLUMN "source_transaction_id" uuid;--> statement-breakpoint
ALTER TABLE "debts" ADD COLUMN "people" integer;--> statement-breakpoint
ALTER TABLE "debts" ADD COLUMN "includes_me" boolean;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_source_transaction_id_transactions_id_fk" FOREIGN KEY ("source_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "debt_payments_debt_transaction_uq" ON "debt_payments" USING btree ("debt_id","transaction_id");--> statement-breakpoint
CREATE INDEX "debt_payments_transaction_idx" ON "debt_payments" USING btree ("transaction_id");--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_source_transaction_id_unique" UNIQUE("source_transaction_id");--> statement-breakpoint
-- Before Sep/2026 transactions stay uncategorized: Reembolsos inflows from then lose the category.
UPDATE "transactions" SET "category_id" = NULL
WHERE "date" < '2026-09-01'
  AND "category_id" = (SELECT "id" FROM "categories" WHERE "name" = 'Reembolsos' AND "parent_id" IS NULL);
