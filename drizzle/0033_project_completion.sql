ALTER TABLE "project_items" ADD COLUMN "direction" "recurring_direction" DEFAULT 'out' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "completed_on" date;--> statement-breakpoint
-- Archived projects count as completed (no date was kept: today).
UPDATE "projects" SET "completed_on" = CURRENT_DATE WHERE "archived";
