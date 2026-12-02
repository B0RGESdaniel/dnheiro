import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";
import { moneyText, optionalMoneyText } from "@/lib/money-schema";

/** A goal: a target amount, and either a final date (the app asks per month) or a monthly contribution. */
export const goalInputSchema = z
  .object({
    name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
    color: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^#[0-9a-f]{6}$/, "Cor inválida"),
    targetAmount: moneyText(),
    progressMode: z.enum(["target_date", "monthly"]),
    // Empty = no final date (monthly only).
    targetMonth: z
      .string()
      .trim()
      .transform((v) => v || null)
      .refine((v) => v === null || isValidYearMonth(v), "Mês inválido"),
    monthlyAmount: optionalMoneyText(),
  })
  .refine((g) => g.progressMode !== "target_date" || g.targetMonth !== null, { path: ["targetMonth"], message: "Informe a data final" })
  .refine((g) => g.progressMode !== "monthly" || g.monthlyAmount !== null, { path: ["monthlyAmount"], message: "Informe o aporte mensal" })
  .transform((g) => ({ ...g, monthlyAmount: g.progressMode === "monthly" ? g.monthlyAmount : null }));

export type GoalInput = z.infer<typeof goalInputSchema>;
export type GoalFormValues = z.input<typeof goalInputSchema>;
