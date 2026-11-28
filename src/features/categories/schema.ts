import { z } from "zod";

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
  color: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^#[0-9a-f]{6}$/, "Cor inválida"),
  // "" from the select = top-level.
  parentId: z.union([z.literal("").transform(() => null), z.uuid("Categoria inválida")]).nullable(),
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type CategoryFormValues = z.input<typeof categoryInputSchema>;
