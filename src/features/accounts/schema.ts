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

/** Card days arrive as text from the form, or as numbers. */
const dayInput = z.union([z.string(), z.number()]).optional();

/**
 * Flat on input (one form for accounts and cards), discriminated by type on output:
 * card days are required for a card and dropped for a checking account.
 */
export const accountInputSchema = z
  .object({ type: z.enum(["checking", "credit"]), name, institution, color, closingDay: dayInput, dueDay: dayInput })
  .superRefine((input, ctx) => {
    if (input.type !== "credit") return;
    for (const field of ["closingDay", "dueDay"] as const) {
      const day = dayOfMonth.safeParse(input[field]);
      if (!day.success) ctx.addIssue({ code: "custom", path: [field], message: day.error.issues[0]?.message ?? "Dia inválido" });
    }
  })
  .transform(({ type, name, institution, color, closingDay, dueDay }) =>
    type === "credit"
      ? { type, name, institution, color, closingDay: Number(closingDay), dueDay: Number(dueDay) }
      : { type, name, institution, color },
  );

export type AccountInput = z.infer<typeof accountInputSchema>;
export type AccountFormValues = z.input<typeof accountInputSchema>;

export type AccountField = "name" | "institution" | "color" | "closingDay" | "dueDay";

/** Answer of deleteAccount (creating and editing answer an ActionResult). */
export type AccountFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<AccountField, string>>;
};
