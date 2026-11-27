import { z } from "zod";
import { isValidIsoDate } from "@/lib/dates";
import { SPLIT_DAYS, type VacationSplit, type YearConfig } from "./extras";

const date = z.string().refine(isValidIsoDate, "Data inválida");
const amount = z.number().int().min(0).max(100_000_000).optional();

/** A year's configuration as the editor sends it: the periods' days must follow the split. */
export const yearConfigSchema = z
  .object({
    year: z.number().int().min(2000).max(2100),
    salaryBase: z.number().int().positive().max(100_000_000).nullable(),
    vacation: z
      .object({
        split: z.enum(Object.keys(SPLIT_DAYS) as [VacationSplit, ...VacationSplit[]]),
        periods: z.array(z.object({ start: date, days: z.number().int(), amount })).length(2),
        advance13thOnPeriod: z.number().int().min(0).max(1).optional(),
        advanceAmount: amount,
      })
      .refine((v) => v.periods.every((p, i) => p.days === SPLIT_DAYS[v.split][i]), { message: "Dias não batem com o formato" })
      .refine((v) => v.periods[0]!.start < v.periods[1]!.start, { message: "O 2º período começa depois do 1º" })
      .nullable(),
    thirteenth: z.object({ installments: z.array(z.object({ date, amount })).min(1, "Informe ao menos uma parcela").max(3) }),
  })
  .refine((c) => c.thirteenth.installments.every((i, n, all) => n === 0 || all[n - 1]!.date < i.date), {
    message: "As parcelas do 13º precisam estar em ordem",
  });

export type YearConfigInput = z.infer<typeof yearConfigSchema> & YearConfig;
