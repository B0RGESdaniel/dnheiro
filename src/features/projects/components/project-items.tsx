"use client";

import { useState, useTransition, type ReactNode } from "react";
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
import { formatIsoDate, formatYearMonth } from "@/lib/dates";
import { formatBRL, toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { deleteProjectItem, saveProjectItem, setProjectItemPaid } from "../actions";
import { itemTotals, settlesItem } from "../items";
import type { ProjectItem, ProjectTransaction } from "../queries";
import { projectItemSchema } from "../schema";

const UNPAID = "";

/** What the project is expected to cost and bring in; unpaid items with a month go into the forecast. */
export function ProjectItems({
  projectId,
  items,
  transactions,
}: {
  projectId: string;
  items: ProjectItem[];
  transactions: ProjectTransaction[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<{ ok: boolean; message?: string }>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.message ?? "Não foi possível salvar");
    });
  };
  const used = new Set(items.flatMap((i) => (i.paid ? [i.paid.id] : [])));
  const totals = itemTotals(items);

  return (
    <section className="space-y-2">
      <div className="flex items-baseline gap-3">
        <h3 className="flex-1 font-semibold">Itens</h3>
        {items.length > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {[totals.expense > 0 && `custos ${formatBRL(totals.expense)}`, totals.income > 0 && `receitas ${formatBRL(totals.income)}`]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      </div>
      {items.length > 0 && (
        <ul className={`divide-y divide-divider ${pending ? "opacity-60" : ""}`}>
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1">
                {item.name}
                <span className="block text-xs text-muted-foreground">
                  {item.direction === "in" ? "receita · " : ""}
                  {item.paid
                    ? `${item.direction === "in" ? "recebido" : "pago"} em ${formatIsoDate(item.paid.date)} · estimado ${formatBRL(item.amount)}`
                    : item.month
                      ? `previsto para ${formatYearMonth(item.month)}`
                      : "sem mês: fora da previsão"}
                </span>
              </span>
              <span className={`w-24 text-right tabular-nums ${item.direction === "in" ? "text-positive" : ""}`}>
                {item.direction === "in" ? "+" : ""}
                {formatBRL(item.paid?.amount ?? item.amount)}
              </span>
              <select
                aria-label={`Pagamento de ${item.name}`}
                value={item.paid?.id ?? UNPAID}
                disabled={pending}
                onChange={(e) => run(() => setProjectItemPaid(item.id, e.target.value || null))}
                className="input h-8 w-56 py-0"
              >
                <option value={UNPAID}>{item.direction === "in" ? "A receber" : "A pagar"}</option>
                {transactions
                  .filter((t) => settlesItem(item.direction, t.amount) && (t.id === item.paid?.id || !used.has(t.id)))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {item.direction === "in" ? "Recebido" : "Pago"}: {formatIsoDate(t.date)} · {formatBRL(Math.abs(t.amount))} ·{" "}
                      {t.description.slice(0, 24)}
                    </option>
                  ))}
              </select>
              <ItemDialog
                projectId={projectId}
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
                onClick={() => window.confirm(`Remover "${item.name}"?`) && run(() => deleteProjectItem(item.id))}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <ItemDialog
        projectId={projectId}
        trigger={
          <Button type="button" size="sm" variant="outline">
            Adicionar item
          </Button>
        }
      />
    </section>
  );
}

function ItemDialog({ projectId, item, trigger }: { projectId: string; item?: ProjectItem; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{item ? "Editar item" : "Novo item"}</DialogTitle>
          <DialogDescription>
            Um custo ou uma receita esperada do projeto. Com mês, entra na previsão (saídas ou entradas) até você marcar a
            transação que o pagou ou recebeu. Receitas previstas também aparecem em A receber.
          </DialogDescription>
        </DialogHeader>
        {open && <ItemForm projectId={projectId} item={item} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ItemForm({ projectId, item, onDone }: { projectId: string; item?: ProjectItem; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: projectItemSchema,
    defaultValues: {
      name: item?.name ?? "",
      direction: item?.direction ?? "out",
      amount: item ? toReais(item.amount) : "",
      month: item?.month ?? "",
    },
    action: (values) => saveProjectItem(projectId, values, item?.id),
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;
  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup>
        <TextField control={form.control} name="name" label="Nome" maxLength={60} />
        <SelectField control={form.control} name="direction" label="Tipo">
          <option value="out">Custo (despesa)</option>
          <option value="in">Receita</option>
        </SelectField>
        <TextField control={form.control} name="amount" label="Valor estimado (R$)" inputMode="decimal" />
        <TextField control={form.control} name="month" label="Mês previsto" type="month" description="Vazio: fora da previsão." />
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
