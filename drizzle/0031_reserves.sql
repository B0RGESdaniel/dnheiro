CREATE TYPE "public"."reserve_kind" AS ENUM('emergency', 'goal');--> statement-breakpoint
CREATE TABLE "app_settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"cdi_annual_bp" integer,
	"cdi_date" date,
	CONSTRAINT "app_settings_single_ck" CHECK ("app_settings"."id")
);
--> statement-breakpoint
CREATE TABLE "reserve_allocations" (
	"investment_id" uuid NOT NULL,
	"reserve_id" uuid NOT NULL,
	"share_bp" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reserve_allocations_investment_id_reserve_id_pk" PRIMARY KEY("investment_id","reserve_id"),
	CONSTRAINT "reserve_allocations_share_ck" CHECK ("reserve_allocations"."share_bp" BETWEEN 1 AND 10000)
);
--> statement-breakpoint
CREATE TABLE "reserve_dismissals" (
	"investment_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reserve_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reserve_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"reached_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reserve_milestones_amount_uq" UNIQUE("reserve_id","amount"),
	CONSTRAINT "reserve_milestones_amount_ck" CHECK ("reserve_milestones"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "reserves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"kind" "reserve_kind" NOT NULL,
	"target_amount" integer NOT NULL,
	"target_month" text,
	"saved_manual" integer DEFAULT 0 NOT NULL,
	"saved_updated_at" timestamp with time zone,
	"project_id" uuid,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reserves_name_unique" UNIQUE("name"),
	CONSTRAINT "reserves_project_id_unique" UNIQUE("project_id"),
	CONSTRAINT "reserves_values_ck" CHECK ("reserves"."target_amount" > 0 AND "reserves"."saved_manual" >= 0
        AND ("reserves"."target_month" IS NULL OR "reserves"."target_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'))
);
--> statement-breakpoint
ALTER TABLE "reserve_allocations" ADD CONSTRAINT "reserve_allocations_investment_id_investments_id_fk" FOREIGN KEY ("investment_id") REFERENCES "public"."investments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserve_allocations" ADD CONSTRAINT "reserve_allocations_reserve_id_reserves_id_fk" FOREIGN KEY ("reserve_id") REFERENCES "public"."reserves"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserve_dismissals" ADD CONSTRAINT "reserve_dismissals_investment_id_investments_id_fk" FOREIGN KEY ("investment_id") REFERENCES "public"."investments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserve_milestones" ADD CONSTRAINT "reserve_milestones_reserve_id_reserves_id_fk" FOREIGN KEY ("reserve_id") REFERENCES "public"."reserves"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserves" ADD CONSTRAINT "reserves_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reserve_allocations_reserve_idx" ON "reserve_allocations" USING btree ("reserve_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reserves_one_emergency_uq" ON "reserves" USING btree ("kind") WHERE "reserves"."kind" = 'emergency';--> statement-breakpoint
-- Latest CDI (Banco Central, series 4389) when this was written; the sync keeps it fresh.
INSERT INTO "app_settings" ("cdi_annual_bp", "cdi_date") VALUES (1365, '2026-11-25');--> statement-breakpoint
-- Projects' pots become reserves: "Reserva de emergência" is the emergency reserve (its project goes),
-- the others are goals linked to their project.
INSERT INTO "reserves" ("name", "color", "kind", "target_amount", "target_month", "saved_manual", "saved_updated_at", "project_id")
SELECT "name", "color",
  (CASE WHEN "name" = 'Reserva de emergência' THEN 'emergency' ELSE 'goal' END)::"reserve_kind",
  "target_amount", "target_month", "saved_manual", "saved_updated_at",
  CASE WHEN "name" = 'Reserva de emergência' THEN NULL ELSE "id" END
FROM "projects" WHERE "target_amount" IS NOT NULL;--> statement-breakpoint
INSERT INTO "reserve_allocations" ("investment_id", "reserve_id", "share_bp", "created_at")
SELECT ip."investment_id", r."id", 10000, ip."created_at"
FROM "investment_projects" ip
JOIN "projects" p ON p."id" = ip."project_id"
JOIN "reserves" r ON r."name" = p."name";--> statement-breakpoint
INSERT INTO "reserve_dismissals" ("investment_id", "created_at")
SELECT "investment_id", "created_at" FROM "investment_projects" WHERE "project_id" IS NULL;--> statement-breakpoint
DELETE FROM "projects" p
WHERE p."name" = 'Reserva de emergência'
  AND NOT EXISTS (SELECT 1 FROM "transactions" t WHERE t."project_id" = p."id")
  AND NOT EXISTS (SELECT 1 FROM "project_items" i WHERE i."project_id" = p."id");
