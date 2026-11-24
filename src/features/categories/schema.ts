import { z } from "zod";

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
  color: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^#[0-9a-f]{6}$/, "Cor inválida"),
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;

export type CategoryFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<keyof CategoryInput, string>>;
};
