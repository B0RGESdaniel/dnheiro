CREATE TABLE "savings_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"target_amount" integer NOT NULL,
	"target_month" text NOT NULL,
	"saved_amount" integer DEFAULT 0 NOT NULL,
	"saved_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "savings_goals_values_ck" CHECK ("savings_goals"."target_amount" > 0 AND "savings_goals"."saved_amount" >= 0 AND "savings_goals"."target_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
