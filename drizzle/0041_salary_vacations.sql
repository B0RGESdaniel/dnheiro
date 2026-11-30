CREATE TABLE "salary_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"gross" integer NOT NULL,
	"category_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "salary_settings_ck" CHECK ("salary_settings"."id" = 1 AND "salary_settings"."gross" > 0)
);
--> statement-breakpoint
CREATE TABLE "vacations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"start_date" date NOT NULL,
	"days" integer NOT NULL,
	"thirteenth_advance" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vacations_start_date_unique" UNIQUE("start_date"),
	CONSTRAINT "vacations_values_ck" CHECK ("vacations"."days" BETWEEN 1 AND 30 AND ("vacations"."thirteenth_advance" IS NULL OR "vacations"."thirteenth_advance" > 0))
);
--> statement-breakpoint
ALTER TABLE "salary_settings" ADD CONSTRAINT "salary_settings_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;