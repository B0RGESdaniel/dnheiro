import { z } from "zod";
import { isValidIsoDate } from "@/lib/dates";
import { moneyText } from "@/lib/money-schema";

export const salarySchema = z.object({
  gross: moneyText(),
  categoryId: z.uuid("Escolha a categoria do salário"),
});

export type SalaryFormValues = z.input<typeof salarySchema>;

/** A vacation: first day, days off (1–30) and the 13th's advance paid with it, if any. */
export const vacationSchema = z.object({
  start: z.string().refine(isValidIsoDate, "Data inválida"),
  days: z
    .string()
    .trim()
    .regex(/^\d{1,2}$/, "Dias inválidos")
    .transform(Number)
    .refine((n) => n >= 1 && n <= 30, "De 1 a 30 dias"),
  thirteenthAdvance: z.union([z.literal("").transform(() => null), moneyText()]),
});

export type VacationFormValues = z.input<typeof vacationSchema>;
