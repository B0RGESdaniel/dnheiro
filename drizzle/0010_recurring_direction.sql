CREATE TYPE "public"."recurring_direction" AS ENUM('out', 'in');--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD COLUMN "direction" "recurring_direction" DEFAULT 'out' NOT NULL;