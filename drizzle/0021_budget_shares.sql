CREATE TYPE "public"."budget_group" AS ENUM('fixed', 'variable', 'save', 'invest');--> statement-breakpoint
CREATE TABLE "budget_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" text,
	"group" "budget_group" NOT NULL,
	"share_bp" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_shares_key_uq" UNIQUE NULLS NOT DISTINCT("month","group"),
	CONSTRAINT "budget_shares_values_ck" CHECK ("budget_shares"."share_bp" BETWEEN 0 AND 10000 AND ("budget_shares"."month" IS NULL OR "budget_shares"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'))
);
--> statement-breakpoint
-- The check compares kind with the enum: drop it while the enum is swapped, then restore it.
ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_values_ck";--> statement-breakpoint
ALTER TABLE "budget_lines" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."budget_kind";--> statement-breakpoint
CREATE TYPE "public"."budget_kind" AS ENUM('income', 'cap');--> statement-breakpoint
ALTER TABLE "budget_lines" ALTER COLUMN "kind" SET DATA TYPE "public"."budget_kind" USING "kind"::"public"."budget_kind";--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_values_ck" CHECK ("budget_lines"."amount" >= 0 AND ("budget_lines"."month" IS NULL OR "budget_lines"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
        AND (("budget_lines"."kind" = 'cap') = ("budget_lines"."category_id" IS NOT NULL)));