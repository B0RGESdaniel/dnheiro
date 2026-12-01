"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { ColorDot } from "@/components/color-dot";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import type { LinkCandidate, PlannedInMonth } from "@/features/budget/plan-queries";
import { formatShortDate, formatYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL, toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { deletePlannedExpense, linkPlannedExpense, savePlannedExpense } from "../actions";
import { plannedExpenseSchema } from "../schema";

export type PlannedOptions = {
  categories: { id: string; name: string }[];
  projects: { id: string; name: string }[];
};

const shortMonth = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!.slice(0, 3);

/** Planned expenses with edit, remove and, once their month has come, linking the purchase. */
export function PlannedExpenseList({
  items,
  candidates,
  options,
  showMonth = false,
}: {
  items: PlannedInMonth[];
  /** Only for the entries whose month has come. */
  candidates: Record<string, LinkCandidate[]>;
  options: PlannedOptions;
  showMonth?: boolean;
}) {
  if (items.length === 0) return <p className="py-1.5 text-sm text-muted-foreground">Nenhum gasto previsto.</p>;
  return (
    <ul className="divide-y divide-divider text-sm">
      {items.map((item) => (
        <PlannedRow key={item.id} item={item} candidates={candidates[item.id]} options={options} showMonth={showMonth} />
      ))}
    </ul>
  );
}

function PlannedRow({
  item,
  candidates,
  options,
  showMonth,
}: {
  item: PlannedInMonth;
  candidates: LinkCandidate[] | undefined;
  options: PlannedOptions;
  showMonth: boolean;
}) {
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  function run(action: () => Promise<{ ok: boolean; message?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.message ?? "Não deu certo");
    });
  }

  const meta = [
    showMonth && shortMonth(item.month),
    item.date && `dia ${Number(item.date.slice(8, 10))}`,
  ].filter(Boolean);

  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 py-2">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <span className="truncate">{item.name}</span>
        {item.project && (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 text-[11px] text-soft">
            <ColorDot color={item.project.color} className="size-1.5" />
            {item.project.name}
          </span>
        )}
      </span>
      <span className="text-right tabular-nums">{formatBRL(item.amount)}</span>
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        {item.category && <ColorDot color={item.category.color} className="size-2" />}
        <span className="truncate">{[item.category?.name ?? "sem categoria", ...meta].join(" · ")}</span>
      </span>
      <span className="flex items-center justify-end gap-3 text-xs">
        {candidates && (
          <button type="button" className="text-primary hover:underline" onClick={() => setLinking(!linking)} aria-expanded={linking}>
            Vincular compra
          </button>
        )}
        <PlannedExpenseDialog
          month={item.month}
          item={item}
          options={options}
          trigger={
            <button type="button" className="text-muted-foreground hover:text-foreground">
              Editar
            </button>
          }
        />
        <button
          type="button"
          disabled={pending}
          className="text-muted-foreground hover:text-destructive"
          onClick={async () => {
            if (await confirm({ title: `Remover "${item.name}"?`, action: "Remover", destructive: true })) run(() => deletePlannedExpense(item.id));
          }}
        >
          Remover
        </button>
      </span>
      {linking && candidates && (
        <div className="col-span-2 mt-1.5 rounded-lg border border-border px-3 py-1.5">
          <p className="text-xs text-muted-foreground">
            Compras de {shortMonth(item.month)} perto de {formatBRL(item.amount)}
          </p>
          {candidates.length === 0 ? (
            <p className="py-1.5 text-xs text-muted-foreground">Nenhuma ainda.</p>
          ) : (
            <ul className="divide-y divide-divider">
              {candidates.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate" title={c.description}>
                    {c.description}{" "}
                    <span className="text-xs text-muted-foreground">
                      {formatShortDate(c.date)} · {c.account}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatBRL(c.amount)}</span>
                  <button type="button" disabled={pending} className="text-xs text-primary hover:underline" onClick={() => run(() => linkPlannedExpense(item.id, c.id))}>
                    Vincular
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <span className="col-span-2 text-xs text-destructive">{error}</span>}
    </li>
  );
}

/** Create (no `item`) or edit a planned expense. */
export function PlannedExpenseDialog({
  month,
  item,
  options,
  trigger,
}: {
  month: YearMonth;
  item?: PlannedInMonth;
  options: PlannedOptions;
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? "Editar gasto previsto" : "Novo gasto previsto"}</DialogTitle>
          <DialogDescription>
            Entra nos Fixos do mês. Quando a compra aparecer, vincule e ela passa a contar no lugar do previsto.
          </DialogDescription>
        </DialogHeader>
        {open && <PlannedExpenseForm month={month} item={item} options={options} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function PlannedExpenseForm({
  month,
  item,
  options,
  onDone,
}: {
  month: YearMonth;
  item?: PlannedInMonth;
  options: PlannedOptions;
  onDone: () => void;
}) {
  const { form, submit, pending } = useActionForm({
    schema: plannedExpenseSchema,
    defaultValues: {
      name: item?.name ?? "",
      amount: item ? toReais(item.amount) : "",
      month: item?.month ?? month,
      day: item?.date ? String(Number(item.date.slice(8, 10))) : "",
      categoryId: item?.category?.id ?? "",
      projectId: item?.project?.id ?? "",
    },
    action: (values) => savePlannedExpense(values, item?.id),
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;
  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup>
        <TextField control={form.control} name="name" label="Nome" maxLength={60} />
        <div className="grid grid-cols-2 gap-3">
          <TextField control={form.control} name="amount" label="Valor (R$)" inputMode="decimal" />
          <TextField control={form.control} name="month" label="Mês" type="month" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <SelectField control={form.control} name="categoryId" label="Categoria">
            <option value="">Sem categoria</option>
            {options.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <SelectField control={form.control} name="projectId" label="Tag">
            <option value="">Nenhuma</option>
            {options.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        </div>
        <TextField control={form.control} name="day" label="Dia (opcional)" inputMode="numeric" maxLength={2} className="w-20" />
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
