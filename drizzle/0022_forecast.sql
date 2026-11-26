CREATE TYPE "public"."projection_method" AS ENUM('median6', 'avg3', 'none');--> statement-breakpoint
CREATE TABLE "planned_incomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" text NOT NULL,
	"name" text NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planned_incomes_values_ck" CHECK ("planned_incomes"."amount" > 0 AND "planned_incomes"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "projection" "projection_method" DEFAULT 'avg3' NOT NULL;