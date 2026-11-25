CREATE TYPE "public"."goal_kind" AS ENUM('cap', 'target');--> statement-breakpoint
CREATE TABLE "category_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL,
	"kind" "goal_kind" NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_goals_category_id_unique" UNIQUE("category_id"),
	CONSTRAINT "category_goals_amount_ck" CHECK ("category_goals"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "category_goals" ADD CONSTRAINT "category_goals_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;