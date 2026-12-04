"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Controller } from "react-hook-form";
import { SelectField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  /** The groups it can go in. */
  groups: Option[];
  /** Without one, the dialog is opened from outside through `open`/`onOpenChange`. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** Create (no `category`) or edit a category. The form mounts fresh each time it opens. */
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

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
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
        {groups.length > 0 && (
          <SelectField control={form.control} name="groupId" label="Grupo" description="O grupo soma o gasto e o orçamento das categorias dele.">
            <option value="">Sem grupo</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </SelectField>
        )}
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
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter className="sm:justify-between">
        {category ? (
          <Button
            type="button"
            variant="ghost"
            onClick={remove}
            disabled={deleting || pending}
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
