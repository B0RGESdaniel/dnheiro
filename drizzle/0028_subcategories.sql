ALTER TABLE "categories" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_parent_idx" ON "categories" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_ck" CHECK ("categories"."parent_id" <> "categories"."id");--> statement-breakpoint
-- Data (spec §8): categories by purpose, with subcategories. Nothing is deleted while it still has
-- transactions, rules, recurring items or caps: Assinaturas is emptied first, and the migration
-- stops here if any of its transactions wouldn't have a new home.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "transactions" t JOIN "categories" c ON c."id" = t."category_id"
    WHERE c."name" = 'Assinaturas' AND NOT (
      t."normalized_description" LIKE 'DISNEY PLUS%' OR t."normalized_description" LIKE '%GUILHERME DE MEDEIROS COIMBRA%'
      OR t."normalized_description" LIKE 'ANTHROPIC%' OR t."normalized_description" LIKE 'APPLE.COM/BILL%'
      OR t."normalized_description" LIKE 'IFD*IFOOD CLUB%' OR t."normalized_description" LIKE '%CASHBARBER%'
    )
  ) THEN
    RAISE EXCEPTION 'Assinaturas has transactions this migration does not map';
  END IF;
END $$;--> statement-breakpoint
INSERT INTO "categories" ("name", "color") VALUES ('Tecnologia', '#ec4899'), ('Cuidados pessoais', '#d946ef');--> statement-breakpoint
INSERT INTO "categories" ("name", "color", "parent_id")
SELECT v."name", v."color", p."id"
FROM (VALUES
  ('Uber/99', '#38bdf8', 'Transporte'),
  ('Combustível', '#0369a1', 'Transporte'),
  ('Refeições', '#fb923c', 'Alimentação'),
  ('Lanches/delivery', '#c2410c', 'Alimentação'),
  ('Atividade física', '#0d9488', 'Saúde')
) AS v("name", "color", "parent")
JOIN "categories" p ON p."name" = v."parent";--> statement-breakpoint
UPDATE "categories" SET "parent_id" = (SELECT "id" FROM "categories" WHERE "name" = 'Alimentação') WHERE "name" = 'Mercado';--> statement-breakpoint
CREATE TEMP TABLE "category_moves" ("from_name" text, "to_name" text, "pattern" text);--> statement-breakpoint
INSERT INTO "category_moves" VALUES
  ('Assinaturas', 'Lazer', 'DISNEY PLUS%'),
  ('Assinaturas', 'Lazer', '%GUILHERME DE MEDEIROS COIMBRA%'),
  ('Assinaturas', 'Tecnologia', 'ANTHROPIC%'),
  ('Assinaturas', 'Tecnologia', 'APPLE.COM/BILL%'),
  ('Assinaturas', 'Lanches/delivery', 'IFD*IFOOD CLUB%'),
  ('Assinaturas', 'Cuidados pessoais', '%CASHBARBER%'),
  ('Transporte', 'Uber/99', 'UBER%'),
  ('Transporte', 'Uber/99', '99%'),
  ('Transporte', 'Combustível', '%POSTO%'),
  ('Alimentação', 'Lanches/delivery', 'IFD*%'),
  ('Alimentação', 'Lanches/delivery', '%IFOOD%'),
  ('Alimentação', 'Lanches/delivery', '%DELIVERY%'),
  ('Alimentação', 'Mercado', '%SUPERMERCADO%'),
  ('Saúde', 'Atividade física', '%R D ENSINO DE ESPORTES%');--> statement-breakpoint
UPDATE "transactions" t SET "category_id" = dst."id"
FROM "category_moves" m
JOIN "categories" src ON src."name" = m."from_name"
JOIN "categories" dst ON dst."name" = m."to_name"
WHERE t."category_id" = src."id" AND t."normalized_description" LIKE m."pattern";--> statement-breakpoint
DROP TABLE "category_moves";--> statement-breakpoint
UPDATE "recurring_expenses" r SET "category_id" = c."id"
FROM (VALUES
  ('Disney+', 'Lazer'),
  ('HBO Max', 'Lazer'),
  ('Google One', 'Tecnologia'),
  ('iCloud+', 'Tecnologia'),
  ('Lightroom', 'Tecnologia'),
  ('Clube Ifood', 'Lanches/delivery')
) AS v("item", "category")
JOIN "categories" c ON c."name" = v."category"
WHERE r."name" = v."item";--> statement-breakpoint
UPDATE "category_rules" r SET "category_id" = c."id"
FROM (VALUES
  ('CASHBARBER', 'Cuidados pessoais'),
  ('ANTHROPIC* CLAUDE SUB SA', 'Tecnologia'),
  ('DISNEY PLUS', 'Lazer'),
  ('IFD*IFOOD CLUB', 'Lanches/delivery'),
  ('99*', 'Uber/99'),
  ('uber', 'Uber/99')
) AS v("pattern", "category")
JOIN "categories" c ON c."name" = v."category"
WHERE r."pattern" = v."pattern" AND r."action" = 'categorize';--> statement-breakpoint
-- Empty now (and Rateio / Outras receitas never had any). The NOT EXISTS keep them if anything
-- still points at them; the cascades on rules and caps are never reached.
DELETE FROM "categories" c
WHERE c."name" IN ('Assinaturas', 'Rateio', 'Outras receitas')
  AND NOT EXISTS (SELECT 1 FROM "transactions" t WHERE t."category_id" = c."id")
  AND NOT EXISTS (SELECT 1 FROM "category_rules" r WHERE r."category_id" = c."id")
  AND NOT EXISTS (SELECT 1 FROM "recurring_expenses" r WHERE r."category_id" = c."id")
  AND NOT EXISTS (SELECT 1 FROM "budget_lines" b WHERE b."category_id" = c."id");
