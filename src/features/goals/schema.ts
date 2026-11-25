import { z } from "zod";
import { parseMoney } from "@/lib/money";

const amount = z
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
