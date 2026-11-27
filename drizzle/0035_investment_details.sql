ALTER TABLE "investments" ADD COLUMN "institution" text;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "withdrawable" integer;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "grace_period_date" date;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "liquidity_override" text;