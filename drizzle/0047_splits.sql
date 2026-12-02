CREATE TABLE "split_rejections" (
	"transaction_id" uuid NOT NULL,
	"split_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "split_rejections_transaction_id_split_id_pk" PRIMARY KEY("transaction_id","split_id")
);
--> statement-breakpoint
CREATE TABLE "split_settlements" (
	"split_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "split_settlements_split_id_transaction_id_pk" PRIMARY KEY("split_id","transaction_id"),
	CONSTRAINT "split_settlements_amount_ck" CHECK ("split_settlements"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "splits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid NOT NULL,
	"expected_back" integer NOT NULL,
	"people" integer,
	"includes_me" boolean DEFAULT true NOT NULL,
	"closed_at" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "splits_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "splits_expected_back_ck" CHECK ("splits"."expected_back" > 0)
);
--> statement-breakpoint
ALTER TABLE "split_rejections" ADD CONSTRAINT "split_rejections_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_rejections" ADD CONSTRAINT "split_rejections_split_id_splits_id_fk" FOREIGN KEY ("split_id") REFERENCES "public"."splits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_settlements" ADD CONSTRAINT "split_settlements_split_id_splits_id_fk" FOREIGN KEY ("split_id") REFERENCES "public"."splits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_settlements" ADD CONSTRAINT "split_settlements_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "splits" ADD CONSTRAINT "splits_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "split_settlements_transaction_idx" ON "split_settlements" USING btree ("transaction_id");--> statement-breakpoint
INSERT INTO "splits" ("id", "transaction_id", "expected_back", "people", "includes_me", "closed_at", "created_at")
SELECT "id", "source_transaction_id", "amount", "people", coalesce("includes_me", true), "closed_at", "created_at"
FROM "debts" WHERE "split" AND "source_transaction_id" IS NOT NULL;--> statement-breakpoint
INSERT INTO "split_settlements" ("split_id", "transaction_id", "amount", "created_at")
SELECT p."debt_id", p."transaction_id", p."amount", p."created_at"
FROM "debt_payments" p INNER JOIN "splits" s ON s."id" = p."debt_id"
WHERE p."transaction_id" IS NOT NULL;--> statement-breakpoint
INSERT INTO "split_rejections" ("transaction_id", "split_id", "created_at")
SELECT r."transaction_id", r."debt_id", r."created_at"
FROM "debt_rejections" r INNER JOIN "splits" s ON s."id" = r."debt_id";
