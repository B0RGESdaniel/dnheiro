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
import { deletePlannedEntry, savePlannedEntry } from "../actions";
import type { PlannedEntry } from "../queries";
import { plannedEntryFormSchema } from "../schema";

type Direction = PlannedEntry["direction"];

const WORD: Record<Direction, string> = { in: "entrada", out: "saída" };

const DESCRIPTION: Record<Direction, string> = {
  in: "Algo que você espera receber além do estimado pelo histórico: um bônus, uma venda. 13º e férias ficam no Orçamento.",
  out: "Um gasto pontual além do estimado pelas categorias: um conserto, um presente. Sai da conta corrente no mês.",
};

/** The month's planned entries in one direction, with edit and remove. */
export function PlannedEntryList({ month, direction, items }: { month: YearMonth; direction: Direction; items: PlannedEntry[] }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      {items.length > 0 && (
        <ul className="divide-y divide-divider text-sm">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-1.5">
              <span className="flex-1">{item.name}</span>
              <span className="tabular-nums">{formatBRL(item.amount)}</span>
              <PlannedEntryDialog
                month={month}
                direction={direction}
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
                className="text-destructive"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(`Remover "${item.name}"?`)) return;
                  startTransition(async () => {
                    await deletePlannedEntry(item.id);
                  });
                }}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}
      <PlannedEntryDialog
        month={month}
        direction={direction}
        trigger={
          <Button type="button" size="sm" variant="outline">
            Adicionar {WORD[direction]} planejada
          </Button>
        }
      />
    </div>
  );
}

type DialogProps = { month: YearMonth; direction: Direction; item?: PlannedEntry; trigger: ReactNode };

/** Create (no `item`) or edit a planned entry. */
export function PlannedEntryDialog({ month, direction, item, trigger }: DialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {item ? "Editar" : "Nova"} {WORD[direction]} planejada
          </DialogTitle>
          <DialogDescription>{DESCRIPTION[direction]}</DialogDescription>
        </DialogHeader>
        {open && <PlannedEntryForm month={month} direction={direction} item={item} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function PlannedEntryForm({
  month,
  direction,
  item,
  onDone,
}: {
  month: YearMonth;
  direction: Direction;
  item?: PlannedEntry;
  onDone: () => void;
}) {
  const { form, submit, pending } = useActionForm({
    schema: plannedEntryFormSchema,
    defaultValues: {
      month: item?.month ?? month,
      direction: item?.direction ?? direction,
      name: item?.name ?? "",
      amount: item ? toReais(item.amount) : "",
    },
    action: (values) => savePlannedEntry(values, item?.id),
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
