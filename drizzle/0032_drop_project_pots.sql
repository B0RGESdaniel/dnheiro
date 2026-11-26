ALTER TABLE "investment_projects" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "investment_projects" CASCADE;--> statement-breakpoint
ALTER TABLE "projects" DROP CONSTRAINT "projects_pot_ck";--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "target_amount";--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "target_month";--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "saved_manual";--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "saved_updated_at";