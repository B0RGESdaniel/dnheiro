import { z } from "zod";
import { validatePattern } from "@/features/rules/engine";
import { isValidIsoDate } from "@/lib/dates";
import { parseMoney, toReais } from "@/lib/money";

/** What the actions take; amounts already in cents. */
export const recurringInputSchema = z
  .object({
    name: z.string().trim().min(1, "Dê um nome").max(80),
    matchType: z.enum(["contains", "regex"]),
    pattern: z.string().trim().min(1, "Informe o padrão").max(200),
    accountId: z.uuid().nullable(),
    direction: z.enum(["out", "in"]),
    expectedAmount: z.number().int().positive("Valor deve ser maior que zero"),
    tolerancePct: z.number().int().min(0, "Entre 0 e 100").max(100, "Entre 0 e 100"),
    cadence: z.enum(["monthly", "yearly"]),
    day: z.number().int().min(1, "Dia entre 1 e 31").max(31, "Dia entre 1 e 31"),
    month: z.number().int().min(1).max(12).nullable(),
    windowDays: z.number().int().min(0, "Entre 0 e 15").max(15, "Entre 0 e 15"),
    categoryId: z.uuid().nullable(),
    startDate: z.string().refine(isValidIsoDate, "Data inválida"),
  })
  .superRefine((v, ctx) => {
    const pattern = validatePattern(v.matchType, v.pattern);
    if (!pattern.ok) ctx.addIssue({ code: "custom", path: ["pattern"], message: pattern.error });
  })
  .transform((v) => ({ ...v, month: v.cadence === "yearly" ? v.month : null }))
  .refine((v) => v.cadence === "monthly" || v.month !== null, { message: "Informe o mês", path: ["month"] });

export type RecurringInput = z.input<typeof recurringInputSchema>;

/** A whole number typed in the form ("" is invalid). */
const intText = (message: string) =>
  z
    .string()
    .transform((v) => (v.trim() === "" ? Number.NaN : Number(v)))
    .pipe(z.number({ error: message }).int(message));

/** The form's fields as typed (text), turned into a RecurringInput with the same field names. */
export const recurringFormSchema = z
  .object({
    name: z.string(),
    matchType: z.enum(["contains", "regex"]),
    pattern: z.string(),
    accountId: z.string(),
    direction: z.enum(["out", "in"]),
    expectedAmount: z.string().transform((v, ctx) => {
      try {
        return Math.abs(parseMoney(v, ","));
      } catch {
        ctx.addIssue({ code: "custom", message: "Valor inválido" });
        return z.NEVER;
      }
    }),
    tolerancePct: intText("Entre 0 e 100"),
    cadence: z.enum(["monthly", "yearly"]),
    day: intText("Dia entre 1 e 31"),
    month: z.string(),
    windowDays: intText("Entre 0 e 15"),
    categoryId: z.string(),
    startDate: z.string(),
  })
  .transform((v) => ({
    ...v,
    accountId: v.accountId || null,
    categoryId: v.categoryId || null,
    month: v.cadence === "yearly" ? Number(v.month) : null,
  }))
  .pipe(recurringInputSchema);

export type RecurringFormValues = z.input<typeof recurringFormSchema>;

export function toRecurringFormValues(input: RecurringInput): RecurringFormValues {
  return {
    ...input,
    accountId: input.accountId ?? "",
    categoryId: input.categoryId ?? "",
    expectedAmount: toReais(input.expectedAmount),
    tolerancePct: String(input.tolerancePct),
    day: String(input.day),
    month: String(input.month ?? 1),
    windowDays: String(input.windowDays),
  };
}
