import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";

/** Upper bound for any budget amount (cents): R$ 1 milhão. */
export const MAX_BUDGET_AMOUNT = 100_000_000;

/** A YYYY-MM month. */
export const monthSchema = z.string().refine(isValidYearMonth, "Mês inválido");

const month = monthSchema.nullable();

/** Whose budget: a category's, or a group's unassigned one. */
export const budgetOwnerSchema = z.union([z.object({ categoryId: z.uuid() }).strict(), z.object({ groupId: z.uuid() }).strict()]);

export type BudgetOwner = z.infer<typeof budgetOwnerSchema>;

/** Which line: the owner's default (month null) or its adjustment for a month. */
export const budgetKeySchema = z.object({ month, owner: budgetOwnerSchema });

export type BudgetKey = z.infer<typeof budgetKeySchema>;

export const budgetAmountSchema = z.number().int().min(0).max(MAX_BUDGET_AMOUNT);

/** Where a budget typed in a month goes: every month (the default) or only that one. */
export const capScopeSchema = z.enum(["default", "month"]);

export type CapScope = z.infer<typeof capScopeSchema>;
