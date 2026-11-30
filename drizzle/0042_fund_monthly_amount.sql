ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_key_uq";--> statement-breakpoint
ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_values_ck";--> statement-breakpoint
ALTER TABLE "reserves" DROP CONSTRAINT "reserves_values_ck";--> statement-breakpoint
ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_reserve_id_reserves_id_fk";
--> statement-breakpoint
ALTER TABLE "budget_lines" ALTER COLUMN "category_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "reserves" ADD COLUMN "monthly_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_lines" DROP COLUMN "kind";--> statement-breakpoint
ALTER TABLE "budget_lines" DROP COLUMN "reserve_id";--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_key_uq" UNIQUE NULLS NOT DISTINCT("month","category_id");--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_values_ck" CHECK ("budget_lines"."amount" >= 0 AND ("budget_lines"."month" IS NULL OR "budget_lines"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'));--> statement-breakpoint
ALTER TABLE "reserves" ADD CONSTRAINT "reserves_values_ck" CHECK (("reserves"."target_amount" IS NULL OR "reserves"."target_amount" > 0) AND "reserves"."monthly_amount" >= 0
        AND ("reserves"."target_month" IS NULL OR ("reserves"."target_amount" IS NOT NULL AND "reserves"."target_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')));--> statement-breakpoint
DROP TYPE "public"."budget_kind";