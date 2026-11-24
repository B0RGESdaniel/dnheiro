CREATE TYPE "public"."rule_action" AS ENUM('categorize', 'transfer');--> statement-breakpoint
ALTER TABLE "category_rules" ALTER COLUMN "category_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "balance" integer;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "balance_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "category_rules" ADD COLUMN "action" "rule_action" DEFAULT 'categorize' NOT NULL;--> statement-breakpoint
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_action_ck" CHECK (("category_rules"."action" = 'categorize' AND "category_rules"."category_id" IS NOT NULL) OR ("category_rules"."action" = 'transfer' AND "category_rules"."category_id" IS NULL));