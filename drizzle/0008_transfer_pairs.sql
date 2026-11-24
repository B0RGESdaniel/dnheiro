CREATE TABLE "transfer_rejections" (
	"outflow_id" uuid NOT NULL,
	"inflow_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transfer_rejections_outflow_id_inflow_id_pk" PRIMARY KEY("outflow_id","inflow_id")
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "transfer_peer_id" uuid;--> statement-breakpoint
ALTER TABLE "transfer_rejections" ADD CONSTRAINT "transfer_rejections_outflow_id_transactions_id_fk" FOREIGN KEY ("outflow_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfer_rejections" ADD CONSTRAINT "transfer_rejections_inflow_id_transactions_id_fk" FOREIGN KEY ("inflow_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_transfer_peer_id_transactions_id_fk" FOREIGN KEY ("transfer_peer_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;