import { z } from "zod";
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

/** The "Dividir" helper. `expectedBack` comes prefilled from people/includesMe and stays editable. */
export const splitInputSchema = z.object({
  people: z.int().min(1).max(50).nullable(),
  includesMe: z.boolean(),
  expectedBack: money,
  /** Inflows paying it back and how much of each (the rest of an inflow stays income). */
  settlements: z.array(z.object({ id: z.uuid(), amount: z.int().positive() })).max(50),
});
export type SplitInputValues = z.input<typeof splitInputSchema>;
