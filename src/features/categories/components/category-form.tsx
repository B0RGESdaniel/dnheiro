"use client";

import { useState, type ReactNode } from "react";
import { Controller } from "react-hook-form";
import { SelectField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { METHOD_LABELS, PROJECTION_METHODS } from "@/features/forecast/forecast";
import { useActionForm } from "@/lib/use-action-form";
import { saveCategory } from "../actions";
import type { CategoryListItem } from "../queries";
import { categoryInputSchema } from "../schema";

const DEFAULT_COLOR = "#94a3b8";

type Props = { category?: CategoryListItem; trigger: ReactNode };

/** Create (no `category`) or edit a category. The form mounts fresh each time it opens. */
export function CategoryDialog({ category, trigger }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{category ? "Editar categoria" : "Nova categoria"}</DialogTitle>
          <DialogDescription>A cor aparece como uma bolinha ao lado do nome.</DialogDescription>
        </DialogHeader>
        {open && <CategoryForm category={category} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CategoryForm({ category, onDone }: { category?: CategoryListItem; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: categoryInputSchema,
    defaultValues: {
      name: category?.name ?? "",
      color: category?.color ?? DEFAULT_COLOR,
      projection: category?.projection ?? "avg3",
    },
    action: (values) => saveCategory(values, category?.id),
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup>
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={field.name}>Nome</FieldLabel>
              <Input {...field} id={field.name} aria-invalid={fieldState.invalid} maxLength={40} autoComplete="off" />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="color"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={field.name}>Cor</FieldLabel>
              <Input {...field} id={field.name} type="color" aria-invalid={fieldState.invalid} className="w-16 cursor-pointer p-1" />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <SelectField
          control={form.control}
          name="projection"
          label="Projeção dos próximos meses"
          description="Como o histórico da categoria estima os meses futuros. Com teto no orçamento, vale o teto."
        >
          {PROJECTION_METHODS.map((method) => (
            <option key={method} value={method}>
              {METHOD_LABELS[method]}
            </option>
          ))}
        </SelectField>
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {category ? "Salvar" : "Criar categoria"}
        </Button>
      </DialogFooter>
    </form>
  );
}
