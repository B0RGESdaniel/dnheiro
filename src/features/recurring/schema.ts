import { z } from "zod";
import { isValidIsoDate } from "@/lib/dates";

/** What the form sends; amounts already in cents. */
export const recurringInputSchema = z
  .object({
    name: z.string().trim().min(1, "Dê um nome").max(80),
    matchType: z.enum(["contains", "regex"]),
    pattern: z.string().trim().min(1, "Informe o padrão").max(200),
    accountId: z.uuid().nullable(),
    direction: z.enum(["out", "in"]),
    expectedAmount: z.number().int().positive("Valor deve ser maior que zero"),
    tolerancePct: z.number().int().min(0).max(100),
    cadence: z.enum(["monthly", "yearly"]),
    day: z.number().int().min(1).max(31),
    month: z.number().int().min(1).max(12).nullable(),
    windowDays: z.number().int().min(0).max(15),
    categoryId: z.uuid().nullable(),
    startDate: z.string().refine(isValidIsoDate, "Data inválida"),
  })
  .transform((v) => ({ ...v, month: v.cadence === "yearly" ? v.month : null }))
  .refine((v) => v.cadence === "monthly" || v.month !== null, { message: "Informe o mês", path: ["month"] });

export type RecurringInput = z.input<typeof recurringInputSchema>;
