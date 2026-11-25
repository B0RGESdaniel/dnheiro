"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTransition } from "react";
import { useForm, type DefaultValues, type FieldValues, type Path } from "react-hook-form";
import type { z } from "zod";
import type { ActionResult } from "./action-result";

type Options<TValues extends FieldValues, TOutput> = {
  schema: z.ZodType<TOutput, TValues>;
  defaultValues: NoInfer<DefaultValues<TValues>>;
  /**
   * Receives the raw values (for the server to validate again with the same schema) and the
   * schema's output, for actions that take the parsed shape.
   */
  action: (values: NoInfer<TValues>, parsed: NoInfer<TOutput>) => Promise<ActionResult<Extract<keyof TValues, string>>>;
  onSuccess?: () => void;
};

/**
 * react-hook-form validated by a zod schema on the client, then submitted to a server action.
 * Errors the server returns (e.g. a duplicate name) land on their fields, or on `root`.
 */
export function useActionForm<TValues extends FieldValues, TOutput>({
  schema,
  defaultValues,
  action,
  onSuccess,
}: Options<TValues, TOutput>) {
  const form = useForm<TValues, unknown, TOutput>({
    resolver: zodResolver(schema),
    defaultValues,
  });
  const [pending, startTransition] = useTransition();

  const submit = form.handleSubmit((parsed) =>
    startTransition(async () => {
      const result = await action(form.getValues(), parsed);
      if (result.ok) {
        onSuccess?.();
        return;
      }
      for (const [field, message] of Object.entries(result.fieldErrors ?? {})) {
        if (typeof message === "string") form.setError(field as Path<TValues>, { message });
      }
      if (result.message) form.setError("root", { message: result.message });
    }),
  );

  return { form, submit, pending };
}
