"use client";

import type { ComponentProps, ReactNode } from "react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type BaseProps<TValues extends FieldValues, TOutput> = {
  control: Control<TValues, unknown, TOutput>;
  name: FieldPath<TValues>;
  label: string;
  description?: ReactNode;
};

/** A react-hook-form text input (any `type`) with label, description and error. */
export function TextField<TValues extends FieldValues, TOutput>({
  control,
  name,
  label,
  description,
  ...inputProps
}: BaseProps<TValues, TOutput> & Omit<ComponentProps<typeof Input>, "name">) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
          <Input {...field} {...inputProps} id={field.name} aria-invalid={fieldState.invalid} autoComplete="off" />
          {description && <FieldDescription>{description}</FieldDescription>}
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}

/** A native select (keeps "" as a real option, e.g. "Nenhuma"), styled like the other inputs. */
export function SelectField<TValues extends FieldValues, TOutput>({
  control,
  name,
  label,
  description,
  children,
}: BaseProps<TValues, TOutput> & { children: ReactNode }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
          <select {...field} id={field.name} aria-invalid={fieldState.invalid} className="input">
            {children}
          </select>
          {description && <FieldDescription>{description}</FieldDescription>}
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}
