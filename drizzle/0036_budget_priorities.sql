ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_key_uq";--> statement-breakpoint
ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_values_ck";--> statement-breakpoint
-- budget_kind gains 'reserve'; recreated (instead of ADD VALUE) so the new check can use it in this transaction.
ALTER TABLE "budget_lines" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."budget_kind";--> statement-breakpoint
CREATE TYPE "public"."budget_kind" AS ENUM('income', 'cap', 'reserve');--> statement-breakpoint
ALTER TABLE "budget_lines" ALTER COLUMN "kind" SET DATA TYPE "public"."budget_kind" USING "kind"::"public"."budget_kind";--> statement-breakpoint
-- budget_group: save → reserves; variable splits into essential and lifestyle (half each, as the
-- last 3 months' day-to-day spending split); fixed no longer holds installments.
ALTER TABLE "budget_shares" ALTER COLUMN "group" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."budget_group";--> statement-breakpoint
UPDATE "budget_shares" SET "group" = 'reserves' WHERE "group" = 'save';--> statement-breakpoint
INSERT INTO "budget_shares" ("month", "group", "share_bp")
  SELECT "month", 'essential', "share_bp" / 2 FROM "budget_shares" WHERE "group" = 'variable'
  UNION ALL
  SELECT "month", 'lifestyle', "share_bp" - "share_bp" / 2 FROM "budget_shares" WHERE "group" = 'variable';--> statement-breakpoint
DELETE FROM "budget_shares" WHERE "group" = 'variable';--> statement-breakpoint
CREATE TYPE "public"."budget_group" AS ENUM('fixed', 'reserves', 'invest', 'essential', 'lifestyle');--> statement-breakpoint
ALTER TABLE "budget_shares" ALTER COLUMN "group" SET DATA TYPE "public"."budget_group" USING "group"::"public"."budget_group";--> statement-breakpoint
ALTER TABLE "budget_lines" ADD COLUMN "reserve_id" uuid;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "budget_priority" smallint;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_reserve_id_reserves_id_fk" FOREIGN KEY ("reserve_id") REFERENCES "public"."reserves"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_key_uq" UNIQUE NULLS NOT DISTINCT("month","kind","category_id","reserve_id");--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_values_ck" CHECK ("budget_lines"."amount" >= 0 AND ("budget_lines"."month" IS NULL OR "budget_lines"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
        AND (("budget_lines"."kind" = 'cap') = ("budget_lines"."category_id" IS NOT NULL))
        AND (("budget_lines"."kind" = 'reserve') = ("budget_lines"."reserve_id" IS NOT NULL)));--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_budget_priority_ck" CHECK ("categories"."budget_priority" IN (3, 4));--> statement-breakpoint
-- Essenciais (3); parents of mixed families too, their lifestyle subcategories say 4.
UPDATE "categories" SET "budget_priority" = 3 WHERE "name" IN
  ('Alimentação', 'Mercado', 'Refeições', 'Transporte', 'Combustível', 'Moradia', 'Contas e serviços', 'Saúde', 'Atividade física', 'Educação', 'Tarifas');--> statement-breakpoint
UPDATE "categories" SET "budget_priority" = 4 WHERE "name" IN
  ('Uber/99', 'Lanches/delivery', 'Lazer', 'Compras', 'Cuidados pessoais', 'Tecnologia', 'Presentes e doações', 'Viagem', 'Outros');
