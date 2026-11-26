CREATE TABLE "investment_projects" (
	"investment_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"amount" integer NOT NULL,
	"month" text,
	"transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_items_values_ck" CHECK ("project_items"."amount" > 0 AND ("project_items"."month" IS NULL OR "project_items"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'))
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "target_amount" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "target_month" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "saved_manual" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "saved_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "investment_projects" ADD CONSTRAINT "investment_projects_investment_id_investments_id_fk" FOREIGN KEY ("investment_id") REFERENCES "public"."investments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_projects" ADD CONSTRAINT "investment_projects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_items" ADD CONSTRAINT "project_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_items" ADD CONSTRAINT "project_items_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_items_project_idx" ON "project_items" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_pot_ck" CHECK (("projects"."target_amount" IS NULL OR "projects"."target_amount" > 0) AND "projects"."saved_manual" >= 0
        AND ("projects"."target_month" IS NULL OR ("projects"."target_amount" IS NOT NULL AND "projects"."target_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')));--> statement-breakpoint
-- Savings goals become projects with a pot (same ids, so investment links carry over).
INSERT INTO "projects" ("id", "name", "color", "target_amount", "target_month", "saved_manual", "saved_updated_at", "created_at")
SELECT "id", "name", (ARRAY['#0ea5e9', '#22c55e', '#f59e0b', '#a855f7'])[1 + ((row_number() OVER (ORDER BY "created_at")) - 1) % 4],
  "target_amount", "target_month", "saved_amount", "saved_updated_at", "created_at"
FROM "savings_goals";--> statement-breakpoint
INSERT INTO "investment_projects" ("investment_id", "project_id", "created_at")
SELECT "investment_id", "savings_goal_id", "created_at" FROM "investment_goals";
