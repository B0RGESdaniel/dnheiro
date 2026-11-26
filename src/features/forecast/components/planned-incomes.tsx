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
import { formatYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL, parseMoney, toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { addPlannedIncomes, deletePlannedIncome, savePlannedIncome } from "../actions";
import { salaryExtras } from "../forecast";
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
          <DialogDescription>Algo que você espera receber além do estimado pelo histórico: 13º, férias, bônus.</DialogDescription>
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

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Works out the 13th and the vacation third from the salary and adds them as planned incomes. */
export function SalaryExtrasDialog({ salary, years, trigger }: { salary: number; years: number[]; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Calcular 13º e férias</DialogTitle>
          <DialogDescription>
            O 13º vem metade em novembro e metade em dezembro; nas férias, entra 1/3 do salário a mais. Os valores são
            aproximados (os descontos saem da 2ª parcela e das férias): ajuste depois se precisar.
          </DialogDescription>
        </DialogHeader>
        {open && <SalaryExtrasForm salary={salary} years={years} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SalaryExtrasForm({ salary, years, onDone }: { salary: number; years: number[]; onDone: () => void }) {
  const [salaryText, setSalaryText] = useState(salary > 0 ? toReais(salary) : "");
  const [year, setYear] = useState(years[0]!);
  const [vacation, setVacation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  let cents = 0;
  try {
    cents = Math.abs(parseMoney(salaryText || "0", ","));
  } catch {
    cents = 0;
  }
  const extras = cents > 0 ? salaryExtras({ salary: cents, year, vacationMonth: vacation ? Number(vacation) : null }) : [];

  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (extras.length === 0) return setError("Informe o salário");
        startTransition(async () => {
          const result = await addPlannedIncomes(extras);
          if (result.ok) onDone();
          else setError(result.message ?? "Não foi possível salvar");
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1">
          <span className="block font-medium">Salário líquido</span>
          <input value={salaryText} onChange={(e) => setSalaryText(e.target.value)} inputMode="decimal" className="input w-full" />
        </label>
        <label className="space-y-1">
          <span className="block font-medium">Ano</span>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="input w-full">
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="block font-medium">Mês das férias</span>
          <select value={vacation} onChange={(e) => setVacation(e.target.value)} className="input w-full">
            <option value="">Sem férias</option>
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {formatYearMonth(`${year}-${String(m).padStart(2, "0")}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {salary > 0 && <p className="text-xs text-zinc-500">Sugestão: a mediana de 6 meses das categorias projetadas por mediana.</p>}
      {extras.length > 0 && (
        <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200 px-3">
          {extras.map((e) => (
            <li key={e.month + e.name} className="flex gap-3 py-1.5">
              <span className="w-28 text-zinc-500 capitalize">{formatYearMonth(e.month)}</span>
              <span className="flex-1">{e.name}</span>
              <span className="tabular-nums">{formatBRL(e.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <FieldError>{error}</FieldError>}
      <DialogFooter>
        <Button type="submit" disabled={pending || extras.length === 0}>
          Adicionar {extras.length > 0 ? `${extras.length} entradas` : ""}
        </Button>
      </DialogFooter>
    </form>
  );
}
