CREATE TABLE "investment_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"investment_external_id" text NOT NULL,
	"date" date NOT NULL,
	"type" text,
	"movement_type" text NOT NULL,
	"amount" integer NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_movements_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
CREATE TABLE "investment_snapshots" (
	"investment_external_id" text NOT NULL,
	"date" date NOT NULL,
	"balance" integer NOT NULL,
	"invested_amount" integer,
	CONSTRAINT "investment_snapshots_investment_external_id_date_pk" PRIMARY KEY("investment_external_id","date")
);
--> statement-breakpoint
CREATE INDEX "investment_movements_investment_idx" ON "investment_movements" USING btree ("investment_external_id","date");