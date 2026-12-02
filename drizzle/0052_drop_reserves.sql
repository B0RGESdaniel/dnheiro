ALTER TABLE "investments" DROP CONSTRAINT "investments_fund_id_reserves_id_fk";--> statement-breakpoint
ALTER TABLE "investments" DROP COLUMN "fund_id";--> statement-breakpoint
ALTER TABLE "investments" DROP COLUMN "fund_confirmed_at";--> statement-breakpoint
DROP TABLE "reserves";
