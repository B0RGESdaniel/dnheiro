import { z } from "zod";
import { validatePattern } from "./engine";

export const MATCH_TYPE_LABELS = { contains: "Contém", regex: "Regex" } as const;
/** Values of the "ação" select that set the kind instead of a category. */
export const TRANSFER_OPTION = "transfer" as const;
export const INCOME_OPTION = "income" as const;

export const ruleInputSchema = z
  .object({
    matchType: z.enum(["contains", "regex"], { error: "Escolha o tipo" }),
    pattern: z.string().trim(),
    // One select: a category id, TRANSFER_OPTION or INCOME_OPTION.
    target: z.union([z.literal(TRANSFER_OPTION), z.literal(INCOME_OPTION), z.uuid()], { error: "Escolha a ação" }),
    priority: z
      .union([z.string(), z.number()])
      .transform((value) => (value === "" ? 0 : Number(value)))
      .pipe(
        z
          .number({ error: "Prioridade inválida" })
          .int("Use um número inteiro")
          .min(-1000, "Entre -1000 e 1000")
          .max(1000, "Entre -1000 e 1000"),
      ),
  })
  .superRefine((rule, ctx) => {
    const result = validatePattern(rule.matchType, rule.pattern);
    if (!result.ok) ctx.addIssue({ code: "custom", path: ["pattern"], message: result.error });
  })
  .transform(({ target, ...rule }) =>
    target === TRANSFER_OPTION || target === INCOME_OPTION
      ? { ...rule, action: target, categoryId: null }
      : { ...rule, action: "categorize" as const, categoryId: target },
  );

export type RuleFormValues = z.input<typeof ruleInputSchema>;

export type PatternTestResult =
  | { ok: true; matches: number; examples: string[] }
  | { ok: false; error: string };
