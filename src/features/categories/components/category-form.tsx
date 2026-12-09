"use client";

import { useState, type ReactNode } from "react";
import { Controller } from "react-hook-form";
import { ColorField, SelectField } from "@/components/form-fields";
import { FormFooter } from "@/components/form-footer";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DEFAULT_COLOR } from "@/lib/palette";
import { useActionForm } from "@/lib/use-action-form";
import { saveCategory } from "../actions";
import type { CategoryListItem } from "../queries";
import { categoryInputSchema } from "../schema";

type Option = { id: string; name: string };

type Props = {
  category?: CategoryListItem;
  /** The groups it can go in. */
  groups: Option[];
  /** Without one, the dialog is opened from outside through `open`/`onOpenChange`. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Create (no `category`) or edit a category. Editing keeps to name and color: the kind, the group,
 * the budget and deleting live in the panel. The form mounts fresh each time it opens.
 */
export function CategoryDialog({ category, groups, trigger, open: controlled, onOpenChange }: Props) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{category ? "Editar categoria" : "Nova categoria"}</DialogTitle>
          <DialogDescription>A cor aparece como uma bolinha ao lado do nome.</DialogDescription>
        </DialogHeader>
        {open && <CategoryForm category={category} groups={groups} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CategoryForm({ category, groups, onDone }: { category?: CategoryListItem; groups: Option[]; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: categoryInputSchema,
    defaultValues: {
      name: category?.name ?? "",
      color: category?.color ?? DEFAULT_COLOR,
      groupId: category?.groupId ?? "",
      excluded: category?.excluded ?? false,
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
        <ColorField control={form.control} name="color" />
        {!category && groups.length > 0 && (
          <SelectField
            control={form.control}
            name="groupId"
            label="Grupo"
            description="O grupo soma o gasto e o orçamento das categorias dele."
            noneLabel="Sem grupo"
            options={groups.map((g) => ({ value: g.id, label: g.name }))}
          />
        )}
        {!category && (
        <Controller
          name="excluded"
          control={form.control}
          render={({ field }) => (
            <Field orientation="horizontal">
              <Checkbox id={field.name} checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
              <FieldLabel htmlFor={field.name} className="font-normal">
                Fora do gasto e da renda (ex.: dinheiro que vai para investimentos)
              </FieldLabel>
            </Field>
          )}
        />
        )}
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <FormFooter>
        <Button type="submit" disabled={pending}>
          {category ? "Salvar" : "Criar categoria"}
        </Button>
      </FormFooter>
    </form>
  );
}
