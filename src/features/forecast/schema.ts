import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";
import { parseMoney } from "@/lib/money";

const monthSchema = z.string().refine(isValidYearMonth, "Mês inválido");

/** The planned income form: the amount typed as text in R$. */
export const plannedIncomeFormSchema = z.object({
  month: monthSchema,
  name: z.string().trim().min(1, "Informe o nome").max(60, "Nome muito longo"),
  amount: z.string().transform((text, ctx) => {
    try {
      const cents = parseMoney(text, ",");
      if (cents > 0) return cents;
    } catch {
      // falls through to the issue below
    }
    ctx.addIssue({ code: "custom", message: "Informe um valor maior que zero" });
    return z.NEVER;
  }),
});

export type PlannedIncomeFormValues = z.input<typeof plannedIncomeFormSchema>;
