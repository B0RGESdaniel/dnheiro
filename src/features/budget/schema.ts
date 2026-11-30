import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";

/** Upper bound for any budget amount (cents): R$ 1 milhão. */
export const MAX_BUDGET_AMOUNT = 100_000_000;

/** A YYYY-MM month. */
export const monthSchema = z.string().refine(isValidYearMonth, "Mês inválido");

const month = monthSchema.nullable();

/** Which cap: a category's default (month null) or its adjustment for a month. */
export const budgetKeySchema = z.object({ month, categoryId: z.uuid() });

export type BudgetKey = z.infer<typeof budgetKeySchema>;

export const budgetAmountSchema = z.number().int().min(0).max(MAX_BUDGET_AMOUNT);

/** Where a cap typed in a month goes: every month (the default) or only that one. */
export const capScopeSchema = z.enum(["default", "month"]);

export type CapScope = z.infer<typeof capScopeSchema>;
