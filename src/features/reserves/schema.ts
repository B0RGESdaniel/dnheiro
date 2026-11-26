import { z } from "zod";
import { isValidYearMonth } from "@/lib/dates";
import { moneyText } from "@/lib/money-schema";

export const reserveInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
  color: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^#[0-9a-f]{6}$/, "Cor inválida"),
  kind: z.enum(["emergency", "goal"]),
  targetAmount: moneyText(),
  // Empty = no deadline.
  targetMonth: z
    .string()
    .trim()
    .transform((v) => v || null)
    .refine((v) => v === null || isValidYearMonth(v), "Mês inválido"),
  savedManual: z.union([z.literal("").transform(() => 0), moneyText({ allowZero: true })]),
  // Empty = no project.
  projectId: z.union([z.literal("").transform(() => null), z.uuid()]),
});

export type ReserveInput = z.infer<typeof reserveInputSchema>;
export type ReserveFormValues = z.input<typeof reserveInputSchema>;

/** A pt-BR percentage ("37,5") into basis points (3750). */
export const percentText = ({ min, max }: { min: number; max: number }) =>
  z
    .string()
    .trim()
    .min(1, "Informe o percentual")
    .transform((value, ctx) => {
      const n = Number(value.replace(",", "."));
      const bp = Math.round(n * 100);
      if (Number.isFinite(n) && /^\d+([.,]\d{1,2})?$/.test(value) && bp >= min && bp <= max) return bp;
      ctx.addIssue({ code: "custom", message: "Percentual inválido" });
      return z.NEVER;
    });

export const allocationSchema = z.object({
  investmentId: z.uuid(),
  reserveId: z.uuid(),
  share: percentText({ min: 1, max: 10000 }),
});

export type AllocationFormValues = z.input<typeof allocationSchema>;

export const milestoneSchema = z.object({ amount: moneyText() });
export type MilestoneFormValues = z.input<typeof milestoneSchema>;

/** Basis points as a pt-BR percentage without trailing zeros: 10000 → "100", 3750 → "37,5". */
export function formatPercentBp(bp: number): string {
  return (bp / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}
