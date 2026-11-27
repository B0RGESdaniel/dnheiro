CREATE TABLE "salary_extras" (
	"year" integer PRIMARY KEY NOT NULL,
	"salary_base" integer,
	"vacation" jsonb,
	"thirteenth" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "salary_extras_values_ck" CHECK ("salary_extras"."year" BETWEEN 2000 AND 2100 AND ("salary_extras"."salary_base" IS NULL OR "salary_extras"."salary_base" > 0))
);
