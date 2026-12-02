CREATE TABLE "category_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_groups_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_key_uq";--> statement-breakpoint
ALTER TABLE "budget_lines" ALTER COLUMN "category_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "excluded" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_group_id_category_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."category_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_group_id_category_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."category_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_group_idx" ON "categories" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_key_uq" UNIQUE NULLS NOT DISTINCT("month","category_id","group_id");--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_owner_ck" CHECK (("budget_lines"."category_id" IS NULL) <> ("budget_lines"."group_id" IS NULL));--> statement-breakpoint
-- Flatten: every subcategory becomes a category of its own; no group is created (the owner organizes them in the UI).
UPDATE "categories" SET "parent_id" = NULL WHERE "parent_id" IS NOT NULL;
