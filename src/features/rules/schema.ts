import { z } from "zod";
import { validatePattern } from "./engine";

export const MATCH_TYPE_LABELS = { contains: "Contém", regex: "Regex" } as const;

export const ruleInputSchema = z
  .object({
    matchType: z.enum(["contains", "regex"], { error: "Escolha o tipo" }),
    pattern: z.string().trim(),
    categoryId: z.uuid({ error: "Escolha a categoria" }),
    priority: z.coerce
      .number({ error: "Prioridade inválida" })
      .int("Use um número inteiro")
      .min(-1000, "Entre -1000 e 1000")
      .max(1000, "Entre -1000 e 1000"),
  })
  .superRefine((rule, ctx) => {
    const result = validatePattern(rule.matchType, rule.pattern);
    if (!result.ok) ctx.addIssue({ code: "custom", path: ["pattern"], message: result.error });
  });

export type RuleFormInput = z.infer<typeof ruleInputSchema>;

export type RuleFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<keyof RuleFormInput, string>>;
};

export type PatternTestResult =
  | { ok: true; matches: number; examples: string[] }
  | { ok: false; error: string };
