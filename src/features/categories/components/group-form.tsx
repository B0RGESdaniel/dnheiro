"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Controller } from "react-hook-form";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useActionForm } from "@/lib/use-action-form";
import { deleteGroup, saveGroup } from "../actions";
import { groupInputSchema } from "../schema";

type Group = { id: string; name: string; categoryCount: number };

type Props = {
  group?: Group;
  /** Without one, the dialog is opened from outside through `open`/`onOpenChange`. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** Create (no `group`) or rename a group; undoing it lives in the same dialog. */
export function GroupDialog({ group, trigger, open: controlled, onOpenChange }: Props) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{group ? "Renomear grupo" : "Novo grupo"}</DialogTitle>
          <DialogDescription>Um grupo junta categorias e soma o gasto e o orçamento delas. Ele não recebe transações.</DialogDescription>
        </DialogHeader>
        {open && <GroupForm group={group} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function GroupForm({ group, onDone }: { group?: Group; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: groupInputSchema,
    defaultValues: { name: group?.name ?? "" },
    action: (values) => saveGroup(values, group?.id),
    onSuccess: onDone,
  });
  const [deleting, startDelete] = useTransition();
  const confirm = useConfirm();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const rootError = form.formState.errors.root?.message ?? deleteError;

  async function remove() {
    if (!group) return;
    const ok = await confirm({
      title: `Desfazer o grupo "${group.name}"?`,
      description:
        group.categoryCount > 0
          ? `As ${group.categoryCount === 1 ? "1 categoria fica" : `${group.categoryCount} categorias ficam`} sem grupo, com os orçamentos delas. O orçamento não atribuído do grupo é removido.`
          : "O orçamento não atribuído do grupo é removido.",
      action: "Desfazer grupo",
      destructive: true,
    });
    if (!ok) return;
    startDelete(async () => {
      const result = await deleteGroup(group.id);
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
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter className="sm:justify-between">
        {group ? (
          <Button type="button" variant="ghost" onClick={remove} disabled={deleting || pending} className="text-destructive">
            Desfazer grupo
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending || deleting}>
          {group ? "Salvar" : "Criar grupo"}
        </Button>
      </DialogFooter>
    </form>
  );
}
