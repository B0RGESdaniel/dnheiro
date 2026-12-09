"use client";

import { useState, type ReactNode } from "react";
import { Controller } from "react-hook-form";
import { FormFooter } from "@/components/form-footer";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useActionForm } from "@/lib/use-action-form";
import { saveGroup } from "../actions";
import { groupInputSchema } from "../schema";

type Group = { id: string; name: string };

type Props = {
  group?: Group;
  /** Without one, the dialog is opened from outside through `open`/`onOpenChange`. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** Create (no `group`) or rename a group; undoing it lives in the panel's "⋯". */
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
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <FormFooter>
        <Button type="submit" disabled={pending}>
          {group ? "Salvar" : "Criar grupo"}
        </Button>
      </FormFooter>
    </form>
  );
}
