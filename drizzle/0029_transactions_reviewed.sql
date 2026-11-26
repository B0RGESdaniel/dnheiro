ALTER TABLE "transactions" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
-- Everything stored so far was already seen: only what arrives from now on goes to the Inbox.
UPDATE "transactions" SET "reviewed_at" = now();--> statement-breakpoint
CREATE INDEX "transactions_unreviewed_idx" ON "transactions" USING btree ("date") WHERE "transactions"."reviewed_at" IS NULL;