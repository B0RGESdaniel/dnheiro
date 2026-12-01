"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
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
import { useActionForm } from "@/lib/use-action-form";
import { deleteCategory, saveCategory } from "../actions";
import type { CategoryListItem } from "../queries";
import { categoryInputSchema } from "../schema";

const DEFAULT_COLOR = "#94a3b8";

type Option = { id: string; name: string };

type Props = {
  category?: CategoryListItem;
  /** Top-level categories it can go inside; none when it has subcategories of its own. */
  parents: Option[];
  /** Has subcategories: it can't be deleted until they move. */
  hasChildren?: boolean;
  trigger: ReactNode;
};

/** Create (no `category`) or edit a category. The form mounts fresh each time it opens. */
export function CategoryDialog({ category, parents, hasChildren = false, trigger }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{category ? "Editar categoria" : "Nova categoria"}</DialogTitle>
          <DialogDescription>A cor aparece como uma bolinha ao lado do nome.</DialogDescription>
        </DialogHeader>
        {open && <CategoryForm category={category} parents={parents} hasChildren={hasChildren} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function CategoryForm({
  category,
  parents,
  hasChildren,
  onDone,
}: {
  category?: CategoryListItem;
  parents: Option[];
  hasChildren: boolean;
  onDone: () => void;
}) {
  const { form, submit, pending } = useActionForm({
    schema: categoryInputSchema,
    defaultValues: {
      name: category?.name ?? "",
      color: category?.color ?? DEFAULT_COLOR,
      parentId: category?.parentId ?? "",
    },
    action: (values) => saveCategory(values, category?.id),
    onSuccess: onDone,
  });
  const [deleting, startDelete] = useTransition();
  const confirm = useConfirm();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const rootError = form.formState.errors.root?.message ?? deleteError;

  async function remove() {
    if (!category) return;
    const effects =
      category.transactionCount + category.ruleCount > 0
        ? `${plural(category.transactionCount, "transação ficará", "transações ficarão")} sem categoria e ${plural(category.ruleCount, "regra será excluída", "regras serão excluídas")}.`
        : undefined;
    if (!(await confirm({ title: `Excluir a categoria "${category.name}"?`, description: effects, action: "Excluir", destructive: true }))) return;
    startDelete(async () => {
      const result = await deleteCategory(category.id);
      if (result.ok) onDone();
      else setDeleteError(result.message ?? "Não deu certo");
    });
  }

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
            description="Uma subcategoria soma no total da principal (no mês e no orçamento)."
          >
            <option value="">Nenhuma (categoria principal)</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter className="sm:justify-between">
        {category ? (
          <Button
            type="button"
            variant="ghost"
            onClick={remove}
            disabled={deleting || pending || hasChildren}
            title={hasChildren ? "Mova ou exclua as subcategorias antes" : undefined}
            className="text-destructive"
          >
            Excluir
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending || deleting}>
          {category ? "Salvar" : "Criar categoria"}
        </Button>
      </DialogFooter>
    </form>
  );
}
