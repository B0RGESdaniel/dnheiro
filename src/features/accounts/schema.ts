import { z } from "zod";

export type AccountType = "checking" | "credit";

const name = z.string().trim().min(1, "Informe o nome").max(60, "Nome muito longo");
const institution = z.string().trim().min(1, "Informe a instituição").max(60, "Nome muito longo");
const color = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, "Cor inválida");
const dayOfMonth = z.coerce
  .number({ error: "Informe o dia" })
  .int("Informe um dia válido")
  .min(1, "Dia entre 1 e 31")
  .max(31, "Dia entre 1 e 31");

export const accountInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("checking"), name, institution, color }),
  z.object({ type: z.literal("credit"), name, institution, color, closingDay: dayOfMonth, dueDay: dayOfMonth }),
]);

export type AccountInput = z.infer<typeof accountInputSchema>;

export type AccountField = "name" | "institution" | "color" | "closingDay" | "dueDay";

export type AccountFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<AccountField, string>>;
};
