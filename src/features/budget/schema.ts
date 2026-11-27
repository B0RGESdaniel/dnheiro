import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";

/** Upper bound for any budget amount (cents): R$ 1 milhão. */
export const MAX_BUDGET_AMOUNT = 100_000_000;

const month = z.string().refine(isValidYearMonth, "Mês inválido").nullable();

/** Which amount: the default (month null) or a month's adjustment, of a kind (with its category or reserve). */
export const budgetKeySchema = z
  .object({ month, kind: z.enum(["income", "cap", "reserve"]), categoryId: z.uuid().nullable(), reserveId: z.uuid().nullable() })
  .refine((key) => (key.kind === "cap") === (key.categoryId !== null), { message: "Teto precisa de categoria" })
  .refine((key) => (key.kind === "reserve") === (key.reserveId !== null), { message: "Linha precisa de reserva" });

export type BudgetKey = z.infer<typeof budgetKeySchema>;

export const budgetAmountSchema = z.number().int().min(0).max(MAX_BUDGET_AMOUNT);

/** Which group target: the default or a month's adjustment. */
export const shareKeySchema = z.object({ month, group: z.enum(["fixed", "reserves", "invest", "essential", "lifestyle"]) });

export type ShareKey = z.infer<typeof shareKeySchema>;

/** Basis points of the income: 0–10000. */
export const shareBpSchema = z.number().int().min(0).max(10000);

export const modelSharesSchema = z.object({
  fixed: shareBpSchema,
  reserves: shareBpSchema,
  invest: shareBpSchema,
  essential: shareBpSchema,
  lifestyle: shareBpSchema,
});
