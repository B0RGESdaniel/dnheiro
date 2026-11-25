import { z } from "zod";

/** What a form's server action answers: field errors map onto the form's fields. */
export type ActionFailure<TField extends string = string> = {
  ok: false;
  message?: string;
  fieldErrors?: Partial<Record<TField, string>>;
};

export type ActionResult<TField extends string = string> = { ok: true } | ActionFailure<TField>;

/** The first message of each top-level field, as an ActionResult. */
export function zodFailure<TField extends string>(error: z.ZodError): ActionFailure<TField> {
  const fieldErrors: Partial<Record<TField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !(field in fieldErrors)) fieldErrors[field as TField] = issue.message;
  }
  return { ok: false, fieldErrors };
}
