import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";
import { parseMoney } from "@/lib/money";

/** A pt-BR money string ("1.200,50") into cents; zero only when allowed. */
const money = ({ allowZero = false } = {}) =>
  z
    .string()
    .trim()
    .min(1, "Informe o valor")
    .transform((value, ctx) => {
      try {
        const cents = parseMoney(value, ",");
        if (cents > 0 || (allowZero && cents === 0)) return cents;
      } catch {}
      ctx.addIssue({ code: "custom", message: "Valor inválido" });
      return z.NEVER;
    });

const amount = money();

export const goalInputSchema = z.object({
  categoryId: z.uuid("Escolha a categoria"),
  kind: z.enum(["cap", "target"]),
  amount,
});

export type GoalField = "categoryId" | "kind" | "amount";

export type GoalFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<GoalField, string>>;
};

export const savingsInputSchema = z.object({
  name: z.string().trim().min(1, "Dê um nome").max(60, "Nome muito longo"),
  targetAmount: money(),
  // Empty = no deadline.
  targetMonth: z
    .string()
    .trim()
    .transform((v) => v || null)
    .refine((v) => v === null || isValidYearMonth(v), "Mês inválido"),
  savedAmount: money({ allowZero: true }),
});

export const savedAmountSchema = money({ allowZero: true });

export type SavingsField = "name" | "targetAmount" | "targetMonth" | "savedAmount";

export type SavingsFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<SavingsField, string>>;
};
