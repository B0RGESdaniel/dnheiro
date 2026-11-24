ALTER TABLE "accounts" ADD COLUMN "closing_day" integer;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "due_day" integer;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_card_days_ck" CHECK (("accounts"."type" = 'checking' AND "accounts"."closing_day" IS NULL AND "accounts"."due_day" IS NULL)
        OR ("accounts"."type" = 'credit' AND "accounts"."closing_day" BETWEEN 1 AND 31 AND "accounts"."due_day" BETWEEN 1 AND 31));