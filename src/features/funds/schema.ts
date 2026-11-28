import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";
import { optionalMoneyText } from "@/lib/money-schema";

/** A fund: no target (Investimentos), a target only (Emergência) or a target by a month (a trip). */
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
  })
  .refine((f) => f.targetMonth === null || f.targetAmount !== null, { path: ["targetMonth"], message: "Um prazo precisa de um alvo" });

export type FundInput = z.infer<typeof fundInputSchema>;
export type FundFormValues = z.input<typeof fundInputSchema>;
