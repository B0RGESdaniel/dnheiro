ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_key_uq";--> statement-breakpoint
ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_owner_ck";--> statement-breakpoint
ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_group_id_category_groups_id_fk";
--> statement-breakpoint
ALTER TABLE "budget_lines" ALTER COLUMN "category_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_lines" DROP COLUMN "group_id";--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_key_uq" UNIQUE NULLS NOT DISTINCT("month","category_id");