import { z } from "zod";

const color = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, "Cor inválida");

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
  color,
  // "" from the select = no group.
  groupId: z.union([z.literal("").transform(() => null), z.uuid("Grupo inválido")]).nullable(),
  // Out of spending, income and the budget.
  excluded: z.boolean(),
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type CategoryFormValues = z.input<typeof categoryInputSchema>;

export const groupInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
});

export type GroupFormValues = z.input<typeof groupInputSchema>;
