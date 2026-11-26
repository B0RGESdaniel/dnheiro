"use client";

import { useState, type ReactNode } from "react";
import { Controller, useWatch } from "react-hook-form";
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

type Option = { id: string; name: string };

type Props = {
  category?: CategoryListItem;
  /** Top-level categories it can go inside; none when it has subcategories of its own. */
  parents: Option[];
  trigger: ReactNode;
};

/** Create (no `category`) or edit a category. The form mounts fresh each time it opens. */
export function CategoryDialog({ category, parents, trigger }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{category ? "Editar categoria" : "Nova categoria"}</DialogTitle>
          <DialogDescription>A cor aparece como uma bolinha ao lado do nome.</DialogDescription>
        </DialogHeader>
        {open && <CategoryForm category={category} parents={parents} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CategoryForm({ category, parents, onDone }: { category?: CategoryListItem; parents: Option[]; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: categoryInputSchema,
    defaultValues: {
      name: category?.name ?? "",
      color: category?.color ?? DEFAULT_COLOR,
      projection: category?.projection ?? "avg3",
      parentId: category?.parentId ?? "",
    },
    action: (values) => saveCategory(values, category?.id),
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;
  // The forecast projects the top-level category as a whole, so a subcategory has no method of its own.
  const isSubcategory = Boolean(useWatch({ control: form.control, name: "parentId" }));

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
        {parents.length > 0 && (
          <SelectField
            control={form.control}
            name="parentId"
            label="Dentro de"
            description="Uma subcategoria soma no total da principal (no mês, no orçamento e na previsão)."
          >
            <option value="">Nenhuma (categoria principal)</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
        {!isSubcategory && (
          <SelectField
            control={form.control}
            name="projection"
            label="Projeção dos próximos meses"
            description="Como o histórico da categoria (com as subcategorias) estima os meses futuros. Com teto no orçamento, vale o teto."
          >
            {PROJECTION_METHODS.map((method) => (
              <option key={method} value={method}>
                {METHOD_LABELS[method]}
              </option>
            ))}
          </SelectField>
        )}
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
