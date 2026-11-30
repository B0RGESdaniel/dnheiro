import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";
import { moneyText, optionalMoneyText } from "@/lib/money-schema";

/**
 * A fund: no target (Investimentos), a target only (Emergência) or a target by a month (a trip).
 * The monthly amount is typed for the first two; a deadline fund calculates its own.
 */
export const fundInputSchema = z
  .object({
    name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
    color: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^#[0-9a-f]{6}$/, "Cor inválida"),
    // Empty = no target.
    targetAmount: optionalMoneyText(),
    // Empty = no deadline.
    targetMonth: z
      .string()
      .trim()
      .transform((v) => v || null)
      .refine((v) => v === null || isValidYearMonth(v), "Mês inválido"),
    // Empty = nothing a month.
    monthlyAmount: z.union([z.literal("").transform(() => 0), moneyText({ allowZero: true })]),
  })
  .refine((f) => f.targetMonth === null || f.targetAmount !== null, { path: ["targetMonth"], message: "Um prazo precisa de um alvo" })
  .transform((f) => (f.targetMonth === null ? f : { ...f, monthlyAmount: 0 }));

export type FundInput = z.infer<typeof fundInputSchema>;
export type FundFormValues = z.input<typeof fundInputSchema>;
