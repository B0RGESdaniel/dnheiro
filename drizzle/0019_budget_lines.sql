CREATE TYPE "public"."budget_kind" AS ENUM('income', 'save', 'cap');--> statement-breakpoint
CREATE TABLE "budget_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" text,
	"kind" "budget_kind" NOT NULL,
	"category_id" uuid,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_lines_key_uq" UNIQUE NULLS NOT DISTINCT("month","kind","category_id"),
	CONSTRAINT "budget_lines_values_ck" CHECK ("budget_lines"."amount" >= 0 AND ("budget_lines"."month" IS NULL OR "budget_lines"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
        AND (("budget_lines"."kind" = 'cap') = ("budget_lines"."category_id" IS NOT NULL)))
);
--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;