CREATE TABLE "investments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"subtype" text,
	"status" text,
	"issuer" text,
	"balance" integer NOT NULL,
	"gross_amount" integer,
	"invested_amount" integer,
	"due_date" date,
	"rate" double precision,
	"rate_type" text,
	"updated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investments_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
CREATE TABLE "net_worth_snapshots" (
	"date" date PRIMARY KEY NOT NULL,
	"cash" integer NOT NULL,
	"investments" integer NOT NULL,
	"card_debt" integer NOT NULL,
	"taken_at" timestamp with time zone NOT NULL
);
