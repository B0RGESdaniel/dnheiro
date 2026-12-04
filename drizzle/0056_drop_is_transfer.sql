UPDATE "transactions" SET "kind" = 'transfer' WHERE "is_transfer";--> statement-breakpoint
ALTER TABLE "transactions" DROP COLUMN "is_transfer";
