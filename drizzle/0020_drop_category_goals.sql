-- Caps become default budget lines; income targets are dropped (the budget has no such kind).
INSERT INTO "budget_lines" ("month", "kind", "category_id", "amount")
SELECT NULL, 'cap', "category_id", "amount" FROM "category_goals" WHERE "kind" = 'cap';--> statement-breakpoint
DROP TABLE "category_goals" CASCADE;--> statement-breakpoint
DROP TYPE "public"."goal_kind";