import { z } from "zod";
import { validatePattern } from "@/features/rules/engine";
import { isValidIsoDate, isValidYearMonth } from "@/lib/dates";
import { moneyText } from "@/lib/money-schema";

export const projectInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
  color: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^#[0-9a-f]{6}$/, "Cor inválida"),
});

export const projectItemSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(60, "Nome muito longo"),
  direction: z.enum(["out", "in"]),
  amount: moneyText(),
  // Empty = not scheduled.
  month: z
    .string()
    .trim()
    .transform((v) => v || null)
    .refine((v) => v === null || isValidYearMonth(v), "Mês inválido"),
});

export type ProjectItemFormValues = z.input<typeof projectItemSchema>;

export type ProjectInput = z.infer<typeof projectInputSchema>;
export type ProjectFormValues = z.input<typeof projectInputSchema>;

/** Answer of archiving and deleting (creating and editing answer an ActionResult). */
export type ProjectFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<keyof ProjectInput, string>>;
};

export const projectRuleSchema = z
  .object({
    matchType: z.enum(["contains", "regex"]),
    pattern: z.string().trim(),
    direction: z.enum(["in", "out", "any"]),
    since: z.string().refine(isValidIsoDate, "Informe a data"),
  })
  .superRefine((value, ctx) => {
    const check = validatePattern(value.matchType, value.pattern);
    if (!check.ok) ctx.addIssue({ code: "custom", path: ["pattern"], message: check.error });
  });

export type ProjectRuleFormValues = z.input<typeof projectRuleSchema>;
