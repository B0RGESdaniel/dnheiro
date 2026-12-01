"use client";

import { useState, type ReactNode } from "react";
import { SelectField, TextField } from "@/components/form-fields";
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
import { FieldError, FieldGroup } from "@/components/ui/field";
import { toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { addManualPayment, saveDebt } from "../actions";
import type { DebtListItem } from "../queries";
import { debtInputSchema, manualPaymentSchema } from "../schema";

/** Opened by its `trigger`, or controlled with `open`/`onOpenChange` (from a menu item, say). */
type Opening = { trigger?: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void };

type DebtDialogProps = { debt?: DebtListItem; today: string } & Opening;

function useOpening({ open, onOpenChange }: Opening): [boolean, (open: boolean) => void] {
  const [own, setOwn] = useState(false);
  return [open ?? own, onOpenChange ?? setOwn];
}

/** Create (no `debt`) or edit a debt. The form mounts fresh each time it opens. */
export function DebtDialog({ debt, today, ...opening }: DebtDialogProps) {
  const [open, setOpen] = useOpening(opening);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {opening.trigger && <DialogTrigger asChild>{opening.trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{debt ? "Editar pendência" : "Nova pendência"}</DialogTitle>
          <DialogDescription>
            Com o nome no extrato, qualquer transação dessa pessoa no sentido certo vai para o Inbox (aceita pagamento parcial). Sem
            nome, só uma transação no valor exato do que falta.
          </DialogDescription>
        </DialogHeader>
        {open && <DebtForm debt={debt} today={today} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function DebtForm({ debt, today, onDone }: { debt?: DebtListItem; today: string; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: debtInputSchema,
    defaultValues: {
      direction: debt?.direction ?? "in",
      name: debt?.name ?? "",
      amount: debt ? toReais(debt.amount) : "",
      matchType: debt?.matchType ?? "contains",
      pattern: debt?.pattern ?? "",
      dueDate: debt?.dueDate ?? "",
      startDate: debt?.startDate ?? today,
    },
    action: (values) => saveDebt(values, debt?.id),
    onSuccess: onDone,
  });
  const { control } = form;
  const rootError = form.formState.errors.root?.message;

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup className="gap-4">
        <div className="grid grid-cols-[9rem_1fr] gap-3">
          <SelectField control={control} name="direction" label="Tipo">
            <option value="in">A receber</option>
            <option value="out">A pagar</option>
          </SelectField>
          <TextField control={control} name="name" label="Descrição" maxLength={60} placeholder="Fulano – jantar" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TextField control={control} name="amount" label="Valor (R$)" inputMode="decimal" placeholder="0,00" className="tabular-nums" />
          <TextField control={control} name="dueDate" label="Vencimento (opcional)" type="date" />
        </div>
        <div className="grid grid-cols-[9rem_1fr] gap-3">
          <SelectField control={control} name="matchType" label="Nome no extrato">
            <option value="contains">Contém</option>
            <option value="regex">Regex</option>
          </SelectField>
          <TextField control={control} name="pattern" label="Padrão (opcional)" maxLength={200} placeholder="FULANO DE TAL" className="font-mono" />
        </div>
        <TextField control={control} name="startDate" label="Procurar a partir de" type="date" className="w-44" />
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {debt ? "Salvar" : "Criar pendência"}
        </Button>
      </DialogFooter>
    </form>
  );
}

type PaymentDialogProps = { debt: DebtListItem; today: string } & Opening;

/** A payment without a transaction: cash, or an account outside the app. */
export function ManualPaymentDialog({ debt, today, ...opening }: PaymentDialogProps) {
  const [open, setOpen] = useOpening(opening);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {opening.trigger && <DialogTrigger asChild>{opening.trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Pagamento à mão</DialogTitle>
          <DialogDescription>Dinheiro ou conta fora do app, abatendo de &ldquo;{debt.name}&rdquo;.</DialogDescription>
        </DialogHeader>
        {open && <ManualPaymentForm debt={debt} today={today} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ManualPaymentForm({ debt, today, onDone }: { debt: DebtListItem; today: string; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: manualPaymentSchema,
    defaultValues: { amount: toReais(debt.remaining), date: today },
    action: (values) => addManualPayment(debt.id, values),
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup className="gap-4">
        <TextField control={form.control} name="amount" label="Valor (R$)" inputMode="decimal" className="tabular-nums" />
        <TextField control={form.control} name="date" label="Data" type="date" />
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          Registrar
        </Button>
      </DialogFooter>
    </form>
  );
}
