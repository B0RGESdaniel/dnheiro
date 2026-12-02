CREATE TABLE "account_snapshots" (
	"account_id" uuid NOT NULL,
	"date" date NOT NULL,
	"balance" integer NOT NULL,
	CONSTRAINT "account_snapshots_account_id_date_pk" PRIMARY KEY("account_id","date")
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "counts_as_investment" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "account_snapshots" ADD CONSTRAINT "account_snapshots_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;