import { z } from "zod";
import { validatePattern } from "@/features/rules/engine";
import { isValidIsoDate } from "@/lib/dates";
import { parseMoney } from "@/lib/money";

/** A pt-BR money string ("1.200,50") into positive cents. */
const money = z
  .string()
  .trim()
  .min(1, "Informe o valor")
  .transform((value, ctx) => {
    try {
      const cents = parseMoney(value, ",");
      if (cents > 0) return cents;
    } catch {}
    ctx.addIssue({ code: "custom", message: "Valor inválido" });
    return z.NEVER;
  });

const isoDate = z.string().refine(isValidIsoDate, "Data inválida");
/** Empty means none. */
export const optionalDate = z
  .string()
  .trim()
  .transform((v) => v || null)
  .pipe(isoDate.nullable());

export const debtInputSchema = z
  .object({
    direction: z.enum(["in", "out"]),
    name: z.string().trim().min(1, "Dê um nome").max(60, "Nome muito longo"),
    amount: money,
    matchType: z.enum(["contains", "regex"]),
    /** Empty: no name to look for. */
    pattern: z.string().trim().max(200, "Padrão muito longo"),
    dueDate: optionalDate,
    startDate: isoDate,
  })
  .superRefine((value, ctx) => {
    if (!value.pattern) return;
    const check = validatePattern(value.matchType, value.pattern);
    if (!check.ok) ctx.addIssue({ code: "custom", path: ["pattern"], message: check.error });
  })
  .transform(({ matchType, pattern, ...rest }) => ({
    ...rest,
    matchType: pattern ? matchType : null,
    pattern: pattern || null,
  }));

export type DebtField = "direction" | "name" | "amount" | "matchType" | "pattern" | "dueDate" | "startDate";

export type DebtFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<DebtField, string>>;
};

export const manualPaymentSchema = z.object({ debtId: z.uuid(), amount: money, date: isoDate });

