ALTER TABLE "app_settings" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_shares" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_items" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reserve_allocations" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reserve_dismissals" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reserve_milestones" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "salary_extras" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "app_settings" CASCADE;--> statement-breakpoint
DROP TABLE "budget_shares" CASCADE;--> statement-breakpoint
DROP TABLE "project_items" CASCADE;--> statement-breakpoint
DROP TABLE "reserve_allocations" CASCADE;--> statement-breakpoint
DROP TABLE "reserve_dismissals" CASCADE;--> statement-breakpoint
DROP TABLE "reserve_milestones" CASCADE;--> statement-breakpoint
DROP TABLE "salary_extras" CASCADE;--> statement-breakpoint
ALTER TABLE "reserves" DROP CONSTRAINT "reserves_project_id_unique";--> statement-breakpoint
ALTER TABLE "categories" DROP CONSTRAINT "categories_budget_priority_ck";--> statement-breakpoint
ALTER TABLE "reserves" DROP CONSTRAINT "reserves_values_ck";--> statement-breakpoint
ALTER TABLE "reserves" DROP CONSTRAINT "reserves_project_id_projects_id_fk";
--> statement-breakpoint
DROP INDEX "reserves_one_emergency_uq";--> statement-breakpoint
ALTER TABLE "categories" DROP COLUMN "projection";--> statement-breakpoint
ALTER TABLE "categories" DROP COLUMN "budget_priority";--> statement-breakpoint
ALTER TABLE "planned_incomes" DROP COLUMN "direction";--> statement-breakpoint
ALTER TABLE "reserves" DROP COLUMN "kind";--> statement-breakpoint
ALTER TABLE "reserves" DROP COLUMN "saved_manual";--> statement-breakpoint
ALTER TABLE "reserves" DROP COLUMN "saved_updated_at";--> statement-breakpoint
ALTER TABLE "reserves" DROP COLUMN "project_id";--> statement-breakpoint
ALTER TABLE "reserves" DROP COLUMN "archived";--> statement-breakpoint
ALTER TABLE "reserves" ADD CONSTRAINT "reserves_values_ck" CHECK (("reserves"."target_amount" IS NULL OR "reserves"."target_amount" > 0)
        AND ("reserves"."target_month" IS NULL OR ("reserves"."target_amount" IS NOT NULL AND "reserves"."target_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')));--> statement-breakpoint
DROP TYPE "public"."budget_group";--> statement-breakpoint
DROP TYPE "public"."projection_method";--> statement-breakpoint
DROP TYPE "public"."reserve_kind";