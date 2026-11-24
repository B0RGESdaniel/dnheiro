ALTER TABLE "transactions" ADD COLUMN "payment_for_bill_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_payment_for_bill_id_bills_id_fk" FOREIGN KEY ("payment_for_bill_id") REFERENCES "public"."bills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_payment_for_bill_idx" ON "transactions" USING btree ("payment_for_bill_id");--> statement-breakpoint
ALTER TABLE "bills" DROP COLUMN "status";--> statement-breakpoint
DROP TYPE "public"."bill_status";