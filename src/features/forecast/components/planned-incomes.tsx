"use client";

import { useState, useTransition, type ReactNode } from "react";
import { TextField } from "@/components/form-fields";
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
import type { YearMonth } from "@/lib/dates";
import { formatBRL, toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { deletePlannedIncome, savePlannedIncome } from "../actions";
import type { PlannedIncome } from "../queries";
import { plannedIncomeFormSchema } from "../schema";

/** The month's planned incomes, with edit and remove. */
export function PlannedIncomeList({ month, items }: { month: YearMonth; items: PlannedIncome[] }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      {items.length > 0 && (
        <ul className="divide-y divide-zinc-100 text-sm">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-1.5">
              <span className="flex-1">{item.name}</span>
              <span className="tabular-nums">{formatBRL(item.amount)}</span>
              <PlannedIncomeDialog
                month={month}
                item={item}
                trigger={
                  <Button type="button" size="sm" variant="ghost">
                    Editar
                  </Button>
                }
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-red-600"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(`Remover "${item.name}"?`)) return;
                  startTransition(async () => {
                    await deletePlannedIncome(item.id);
                  });
                }}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}
      <PlannedIncomeDialog
        month={month}
        trigger={
          <Button type="button" size="sm" variant="outline">
            Adicionar entrada planejada
          </Button>
        }
      />
    </div>
  );
}

type DialogProps = { month: YearMonth; item?: PlannedIncome; trigger: ReactNode };

/** Create (no `item`) or edit a planned income. */
export function PlannedIncomeDialog({ month, item, trigger }: DialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{item ? "Editar entrada planejada" : "Nova entrada planejada"}</DialogTitle>
          <DialogDescription>Algo que você espera receber além do estimado pelo histórico: um bônus, uma venda. 13º e férias ficam no Orçamento.</DialogDescription>
        </DialogHeader>
        {open && <PlannedIncomeForm month={month} item={item} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function PlannedIncomeForm({ month, item, onDone }: { month: YearMonth; item?: PlannedIncome; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: plannedIncomeFormSchema,
    defaultValues: { month: item?.month ?? month, name: item?.name ?? "", amount: item ? toReais(item.amount) : "" },
    action: (values) => savePlannedIncome(values, item?.id),
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;
  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup>
        <TextField control={form.control} name="name" label="Nome" maxLength={60} />
        <TextField control={form.control} name="amount" label="Valor (R$)" inputMode="decimal" />
        <TextField control={form.control} name="month" label="Mês" type="month" />
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {item ? "Salvar" : "Adicionar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
