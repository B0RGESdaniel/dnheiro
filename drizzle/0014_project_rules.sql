CREATE TABLE "project_rejections" (
	"transaction_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_rejections_transaction_id_project_id_pk" PRIMARY KEY("transaction_id","project_id")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "match_type" "rule_match_type";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "pattern" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "match_direction" "recurring_direction";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "match_since" date;--> statement-breakpoint
ALTER TABLE "project_rejections" ADD CONSTRAINT "project_rejections_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_rejections" ADD CONSTRAINT "project_rejections_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_rule_ck" CHECK (("projects"."match_type" IS NULL AND "projects"."pattern" IS NULL AND "projects"."match_direction" IS NULL AND "projects"."match_since" IS NULL)
        OR ("projects"."match_type" IS NOT NULL AND "projects"."pattern" IS NOT NULL AND "projects"."match_since" IS NOT NULL));