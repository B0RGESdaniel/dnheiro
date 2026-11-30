CREATE TABLE "spending_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" text,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "spending_targets_month_uq" UNIQUE NULLS NOT DISTINCT("month"),
	CONSTRAINT "spending_targets_values_ck" CHECK ("spending_targets"."amount" >= 0 AND ("spending_targets"."month" IS NULL OR "spending_targets"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'))
);
--> statement-breakpoint
ALTER TABLE "reserves" ADD COLUMN "priority" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "reserves" SET "priority" = ranked.n FROM (
	SELECT "id", row_number() OVER (ORDER BY "target_month" ASC NULLS LAST, "target_amount" ASC NULLS LAST, "name") AS n FROM "reserves"
) AS ranked WHERE "reserves"."id" = ranked."id";
