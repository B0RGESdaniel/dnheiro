"use client";

import type { ComponentProps, ReactNode } from "react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { inPalette, PALETTE } from "@/lib/palette";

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

/** The palette as swatches; a saved color outside it stays as an extra, selected swatch until another is picked. */
export function ColorField<TValues extends FieldValues, TOutput>({
  control,
  name,
  label = "Cor",
}: Omit<BaseProps<TValues, TOutput>, "label" | "description"> & { label?: string }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => {
        const value = String(field.value ?? "").toLowerCase();
        const swatches = inPalette(value) || !value ? PALETTE : [...PALETTE, { name: "Cor atual", hex: value }];
        return (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel id={`${field.name}-label`}>{label}</FieldLabel>
            <div role="radiogroup" aria-labelledby={`${field.name}-label`} className="grid grid-cols-[repeat(8,1.75rem)] gap-2">
              {swatches.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  role="radio"
                  aria-checked={c.hex === value}
                  aria-label={c.name}
                  title={c.name}
                  onClick={() => field.onChange(c.hex)}
                  onBlur={field.onBlur}
                  className="size-7 rounded-full ring-1 ring-foreground/15 ring-inset outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring aria-checked:outline-2 aria-checked:outline-solid aria-checked:outline-foreground"
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        );
      }}
    />
  );
}
