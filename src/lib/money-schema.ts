import { z } from "zod";
import { parseMoney } from "./money";

/** A pt-BR money string ("1.200,50") into positive cents; zero only when allowed. */
export const moneyText = ({ allowZero = false } = {}) =>
  z
    .string()
    .trim()
    .min(1, "Informe o valor")
    .transform((value, ctx) => {
      try {
        const cents = parseMoney(value, ",");
        if (cents > 0 || (allowZero && cents === 0)) return cents;
      } catch {
        // falls through to the issue below
      }
      ctx.addIssue({ code: "custom", message: "Valor inválido" });
      return z.NEVER;
    });

/** Like moneyText, but empty means null. */
export const optionalMoneyText = () => z.union([z.literal("").transform(() => null), moneyText()]);
