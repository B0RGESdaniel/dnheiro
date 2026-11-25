import { z } from "zod";

export const projectInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(40, "Nome muito longo"),
  color: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^#[0-9a-f]{6}$/, "Cor inválida"),
});

export type ProjectInput = z.infer<typeof projectInputSchema>;

export type ProjectFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<keyof ProjectInput, string>>;
};
