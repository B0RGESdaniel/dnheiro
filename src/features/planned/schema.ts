import { z } from "zod";
import { isValidIsoDate, isValidYearMonth } from "@/lib/dates";
import { moneyText } from "@/lib/money-schema";

const optionalId = z
  .string()
  .trim()
  .transform((v) => v || null)
  .refine((v) => v === null || z.uuid().safeParse(v).success, "Opção inválida");

/** A planned expense: a month, an optional day in it, a category and an optional tag. */
export const plannedExpenseSchema = z
  .object({
    name: z.string().trim().min(1, "Informe o nome").max(60, "Nome muito longo"),
    amount: moneyText(),
    month: z.string().refine(isValidYearMonth, "Mês inválido"),
    day: z.string().trim(),
    categoryId: optionalId,
    projectId: optionalId,
  })
  .transform(({ day, ...v }, ctx) => {
    if (day === "") return { ...v, date: null };
    const date = `${v.month}-${day.padStart(2, "0")}`;
    if (/^\d{1,2}$/.test(day) && isValidIsoDate(date)) return { ...v, date };
    ctx.addIssue({ code: "custom", path: ["day"], message: "Dia inválido para o mês" });
    return z.NEVER;
  });

export type PlannedExpenseFormValues = z.input<typeof plannedExpenseSchema>;
