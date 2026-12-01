"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { useWatch } from "react-hook-form";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { addDays, formatShortDate, formatYearMonth, isValidIsoDate, type IsoDate, type YearMonth } from "@/lib/dates";
import { formatBRL, parseMoney, toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { deleteVacation, saveSalary, saveVacation } from "../actions";
import { inss, netSalary, paychecksInMonth, vacationSummary, type Vacation } from "../payroll";
import { salarySchema, vacationSchema } from "../schema";

type Category = { id: string; name: string };

export type SalaryView = { gross: number; category: Category | null; vacations: Vacation[] };

const monthName = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;
const shortMonth = (ym: YearMonth) => `${monthName(ym).slice(0, 3)}/${ym.slice(2, 4)}`;

/** The salary, the vacations and the 13th of the current year and the next. */
export function SalaryCard({ salary, categories, year }: { salary: SalaryView | null; categories: Category[]; year: number }) {
  return (
    <section aria-labelledby="salary" className="card">
      <div className="flex items-center justify-between gap-2">
        <h2 id="salary" className="text-[13px] font-medium text-soft">
          Salário, férias e 13º
        </h2>
        {salary && (
          <VacationDialog
            gross={salary.gross}
            trigger={
              <button type="button" className="btn-secondary px-2.5 py-1 text-xs">
                + Férias
              </button>
            }
          />
        )}
      </div>
      {salary ? (
        <>
          <SalaryRow salary={salary} categories={categories} year={year} />
          {[year, year + 1].map((y) => (
            <YearRows key={y} year={y} salary={salary} />
          ))}
        </>
      ) : (
        <div className="mt-2">
          <p className="text-sm text-muted-foreground">
            Informe o salário bruto e a categoria em que ele cai: a renda de cada mês passa a ser calculada, com férias e 13º.
          </p>
          <SalaryForm categories={categories} onDone={() => undefined} />
        </div>
      )}
    </section>
  );
}

function SalaryRow({ salary, categories, year }: { salary: SalaryView; categories: Category[]; year: number }) {
  return (
    <div className="mt-2 flex items-baseline gap-3 border-b border-divider py-2 text-sm">
      <span className="min-w-0 flex-1">
        Salário bruto
        <span className="block text-xs text-muted-foreground">
          líquido {formatBRL(netSalary(salary.gross, year))} (INSS {formatBRL(inss(salary.gross, year))}) · cai em{" "}
          {salary.category?.name ?? "categoria não escolhida"}
        </span>
      </span>
      <span className="tabular-nums font-medium">{formatBRL(salary.gross)}</span>
      <SalaryDialog
        salary={salary}
        categories={categories}
        trigger={
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground">
            Editar
          </button>
        }
      />
    </div>
  );
}

function YearRows({ year, salary }: { year: number; salary: SalaryView }) {
  const inYear = salary.vacations.filter((v) => v.start.startsWith(String(year)));
  const november = paychecksInMonth(salary.gross, `${year}-11`, salary.vacations).find((p) => p.kind === "thirteenth-first");
  const december = paychecksInMonth(salary.gross, `${year}-12`, salary.vacations).find((p) => p.kind === "thirteenth-second");
  return (
    <>
      <h3 className="mt-4 mb-0.5 text-[13px] font-medium text-soft">{year}</h3>
      <ul className="divide-y divide-divider text-sm">
        {inYear.length === 0 && <li className="py-2 text-muted-foreground">Nenhuma férias marcada.</li>}
        {inYear.map((v) => (
          <VacationRow key={v.id} vacation={v} gross={salary.gross} />
        ))}
        {november && (
          <Row label="13º · 1ª parcela" sub={`até ${formatShortDate(november.date)} · sem descontos`} amount={november.amount} />
        )}
        {december && (
          <Row label="13º · 2ª parcela" sub={`até ${formatShortDate(december.date)} · menos o adiantamento e o INSS`} amount={december.amount} />
        )}
      </ul>
    </>
  );
}

function Row({ label, sub, amount, aside }: { label: ReactNode; sub: ReactNode; amount: number; aside?: ReactNode }) {
  return (
    <li className="flex items-baseline gap-3 py-2">
      <span className="min-w-0 flex-1">
        {label}
        <span className="block text-xs text-muted-foreground">{sub}</span>
      </span>
      <span className="text-right tabular-nums">
        +{formatBRL(amount)}
        {aside && <span className="block text-xs text-muted-foreground">{aside}</span>}
      </span>
    </li>
  );
}

function VacationRow({ vacation, gross }: { vacation: Vacation; gross: number }) {
  const { payment, discounts } = vacationSummary(gross, vacation);
  const end = addDays(vacation.start, vacation.days - 1);
  return (
    <VacationDialog
      gross={gross}
      vacation={vacation}
      trigger={
        <button type="button" className="block w-full text-left hover:bg-sunken">
          <Row
            label={
              <>
                Férias de {monthName(vacation.start.slice(0, 7))} · {vacation.days} dias
                {vacation.thirteenthAdvance !== null && <span className="text-muted-foreground"> + 1ª parcela do 13º</span>}
              </>
            }
            sub={`${formatShortDate(vacation.start)} a ${formatShortDate(end)} · pago ${formatShortDate(payment.date)}`}
            amount={payment.total}
            aside={discounts
              .filter((d) => d.amount > 0)
              .map((d) => `${shortMonth(d.month)} −${formatBRL(d.amount)}`)
              .join(" · ")}
          />
        </button>
      }
    />
  );
}

function SalaryDialog({ salary, categories, trigger }: { salary: SalaryView; categories: Category[]; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Salário</DialogTitle>
          <DialogDescription>O líquido, as férias e o 13º são calculados do bruto, com a tabela do INSS.</DialogDescription>
        </DialogHeader>
        {open && <SalaryForm salary={salary} categories={categories} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SalaryForm({ salary, categories, onDone }: { salary?: SalaryView; categories: Category[]; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: salarySchema,
    defaultValues: {
      gross: salary ? toReais(salary.gross) : "",
      categoryId: salary?.category?.id ?? categories.find((c) => c.name === "Salário")?.id ?? "",
    },
    action: saveSalary,
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;
  return (
    <form onSubmit={submit} className="mt-3 space-y-4">
      <FieldGroup>
        <div className="grid grid-cols-2 gap-3">
          <TextField control={form.control} name="gross" label="Salário bruto (R$)" inputMode="decimal" />
          <SelectField control={form.control} name="categoryId" label="Cai na categoria">
            <option value="">Escolha</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
        </div>
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

const DAY_OPTIONS = [30, 20, 15, 10];

function VacationDialog({ gross, vacation, trigger }: { gross: number; vacation?: Vacation; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{vacation ? "Editar férias" : "Marcar férias"}</DialogTitle>
          <DialogDescription>O pagamento entra antes das férias; os dias saem do salário dos meses em que caem.</DialogDescription>
        </DialogHeader>
        {open && <VacationForm gross={gross} vacation={vacation} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function VacationForm({ gross, vacation, onDone }: { gross: number; vacation?: Vacation; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: vacationSchema,
    defaultValues: {
      start: vacation?.start ?? "",
      days: String(vacation?.days ?? 30),
      thirteenthAdvance: vacation?.thirteenthAdvance ? toReais(vacation.thirteenthAdvance) : "",
    },
    action: (values) => saveVacation(values, vacation?.id),
    onSuccess: onDone,
  });
  const [removing, startRemove] = useTransition();
  const confirm = useConfirm();
  const [start, days, advance] = useWatch({ control: form.control, name: ["start", "days", "thirteenthAdvance"] });
  const rootError = form.formState.errors.root?.message;
  const dayCount = Number(days);
  const custom = !DAY_OPTIONS.includes(dayCount);

  return (
    <form onSubmit={submit} className="space-y-4">
      <FieldGroup>
        <div>
          <span className="text-sm font-medium">Dias de férias</span>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {DAY_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={dayCount === n}
                onClick={() => form.setValue("days", String(n), { shouldValidate: true })}
                className="rounded-full border border-input px-3 py-0.5 text-xs aria-pressed:border-transparent aria-pressed:bg-brand-soft aria-pressed:font-medium aria-pressed:text-primary"
              >
                {n}
              </button>
            ))}
            <input
              aria-label="Outro número de dias"
              inputMode="numeric"
              maxLength={2}
              placeholder="outro"
              value={custom ? days : ""}
              onChange={(e) => form.setValue("days", e.target.value, { shouldValidate: true })}
              className="w-16 rounded-full border border-input bg-background px-3 py-0.5 text-xs outline-none focus:border-ring"
            />
          </div>
          {form.formState.errors.days && <FieldError>{form.formState.errors.days.message}</FieldError>}
        </div>
        <TextField control={form.control} name="start" label="Primeiro dia" type="date" />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={advance !== ""}
            onChange={(e) => form.setValue("thirteenthAdvance", e.target.checked ? toReais(Math.round(gross / 2)) : "")}
          />
          Adiantar a 1ª parcela do 13º
        </label>
        {advance !== "" && (
          <TextField control={form.control} name="thirteenthAdvance" label="1ª parcela do 13º (R$)" inputMode="decimal" className="w-40" />
        )}
      </FieldGroup>
      <VacationPreview gross={gross} start={start} days={dayCount} advance={advance} />
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter className="sm:justify-between">
        {vacation ? (
          <Button
            type="button"
            variant="ghost"
            disabled={removing}
            onClick={async () => {
              if (await confirm({ title: "Excluir estas férias?", action: "Excluir", destructive: true })) startRemove(async () => void ((await deleteVacation(vacation.id)).ok && onDone()));
            }}
          >
            Excluir
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}

function centsOrNull(text: string): number | null {
  try {
    return parseMoney(text, ",") || null;
  } catch {
    return null;
  }
}

function VacationPreview({ gross, start, days, advance }: { gross: number; start: IsoDate; days: number; advance: string }) {
  if (!isValidIsoDate(start) || !Number.isInteger(days) || days < 1 || days > 30) return null;
  const advanceCents = advance === "" ? null : centsOrNull(advance);
  const { payment, discounts, extra } = vacationSummary(gross, { id: "preview", start, days, thirteenthAdvance: advanceCents });
  return (
    <div className="rounded-lg border border-divider bg-sunken px-3 py-2 text-sm">
      <p className="text-xs text-muted-foreground">
        Volta em {formatShortDate(addDays(start, days))}. Valores estimados: quando cair, vale o que caiu.
      </p>
      <ul className="mt-1.5 space-y-0.5">
        <li className="flex justify-between gap-3">
          <span>{formatShortDate(payment.date)} · pagamento das férias</span>
          <span className="tabular-nums text-positive">+{formatBRL(payment.net)}</span>
        </li>
        {payment.thirteenthAdvance > 0 && (
          <li className="flex justify-between gap-3">
            <span>{formatShortDate(payment.date)} · 1ª parcela do 13º</span>
            <span className="tabular-nums text-positive">+{formatBRL(payment.thirteenthAdvance)}</span>
          </li>
        )}
        {discounts.map((d) => (
          <li key={d.month} className="flex justify-between gap-3">
            <span>salário que cai em {monthName(d.month)}</span>
            <span className="tabular-nums">−{formatBRL(d.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex justify-between gap-3 border-t border-border pt-1.5">
        <span className="text-muted-foreground">Dinheiro a mais de verdade</span>
        <span className="font-medium tabular-nums">{formatBRL(extra)}</span>
      </div>
    </div>
  );
}
