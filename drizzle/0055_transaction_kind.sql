CREATE TYPE "public"."transaction_kind" AS ENUM('regular', 'income', 'transfer');--> statement-breakpoint
-- rule_action gains 'income'; recreated (instead of ADD VALUE) so the new check can use it in this transaction.
ALTER TABLE "category_rules" DROP CONSTRAINT "category_rules_action_ck";--> statement-breakpoint
ALTER TABLE "category_rules" ALTER COLUMN "action" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "category_rules" ALTER COLUMN "action" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."rule_action";--> statement-breakpoint
CREATE TYPE "public"."rule_action" AS ENUM('categorize', 'transfer', 'income');--> statement-breakpoint
ALTER TABLE "category_rules" ALTER COLUMN "action" SET DATA TYPE "public"."rule_action" USING "action"::"public"."rule_action";--> statement-breakpoint
ALTER TABLE "category_rules" ALTER COLUMN "action" SET DEFAULT 'categorize';--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "kind" "transaction_kind" DEFAULT 'regular' NOT NULL;--> statement-breakpoint
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_action_ck" CHECK (("category_rules"."action" = 'categorize' AND "category_rules"."category_id" IS NOT NULL) OR ("category_rules"."action" IN ('transfer', 'income') AND "category_rules"."category_id" IS NULL));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_income_category_ck" CHECK ("transactions"."kind" <> 'income' OR "transactions"."category_id" IS NULL);
