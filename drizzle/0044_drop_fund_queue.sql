ALTER TABLE "reserves" DROP CONSTRAINT "reserves_values_ck";--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_paid_by_fund_id_reserves_id_fk";
--> statement-breakpoint
DROP INDEX "transactions_paid_by_fund_idx";--> statement-breakpoint
ALTER TABLE "reserves" DROP COLUMN "monthly_amount";--> statement-breakpoint
ALTER TABLE "reserves" DROP COLUMN "priority";--> statement-breakpoint
ALTER TABLE "transactions" DROP COLUMN "paid_by_fund_id";--> statement-breakpoint
ALTER TABLE "reserves" ADD CONSTRAINT "reserves_values_ck" CHECK (("reserves"."target_amount" IS NULL OR "reserves"."target_amount" > 0)
        AND ("reserves"."target_month" IS NULL OR ("reserves"."target_amount" IS NOT NULL AND "reserves"."target_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')));