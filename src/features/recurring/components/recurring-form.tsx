"use client";

import { useWatch } from "react-hook-form";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { FieldError, FieldGroup } from "@/components/ui/field";
import type { ActionResult } from "@/lib/action-result";
import { useActionForm } from "@/lib/use-action-form";
import { recurringFormSchema, toRecurringFormValues, type RecurringInput } from "../schema";

type Option = { id: string; name: string };

type Props = {
  defaults: RecurringInput;
  accounts: Option[];
  categories: Option[];
  submitLabel: string;
  /** Shown under the title, e.g. how many occurrences will be linked. */
  note?: string;
  onSubmit: (input: RecurringInput) => Promise<ActionResult<keyof RecurringInput>>;
  /** After a successful save. */
  onDone: () => void;
  onCancel: () => void;
};

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function RecurringForm({ defaults, accounts, categories, submitLabel, note, onSubmit, onDone, onCancel }: Props) {
  const { form, submit, pending } = useActionForm({
    schema: recurringFormSchema,
    defaultValues: toRecurringFormValues(defaults),
    action: (_values, input) => onSubmit(input),
    onSuccess: onDone,
  });
  const cadence = useWatch({ control: form.control, name: "cadence" });
  const rootError = form.formState.errors.root?.message;
  const control = form.control;

  return (
    <form onSubmit={submit} className="space-y-4">
      {note && <p className="text-sm text-zinc-600">{note}</p>}

      <FieldGroup className="gap-4">
        <TextField control={control} name="name" label="Nome" />

        <div className="grid grid-cols-[8rem_1fr] gap-3">
          <SelectField control={control} name="matchType" label="Reconhecer por">
            <option value="contains">Contém</option>
            <option value="regex">Regex</option>
          </SelectField>
          <TextField control={control} name="pattern" label="Padrão na descrição" className="font-mono" />
        </div>

        <div className="grid grid-cols-[7rem_1fr_1fr] gap-3">
          <SelectField control={control} name="direction" label="Tipo">
            <option value="out">Saída</option>
            <option value="in">Entrada</option>
          </SelectField>
          <TextField control={control} name="expectedAmount" label="Valor esperado (R$)" inputMode="decimal" className="tabular-nums" />
          <TextField
            control={control}
            name="tolerancePct"
            label="Variação aceita (%)"
            type="number"
            min={0}
            max={100}
            description="0 para assinaturas; ~30 para contas como luz."
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <SelectField control={control} name="cadence" label="Repete">
            <option value="monthly">Todo mês</option>
            <option value="yearly">Todo ano</option>
          </SelectField>
          {cadence === "yearly" && (
            <SelectField control={control} name="month" label="Mês">
              {MONTHS.map((m, i) => (
                <option key={m} value={String(i + 1)}>
                  {m}
                </option>
              ))}
            </SelectField>
          )}
          <TextField control={control} name="day" label="Dia" type="number" min={1} max={31} />
          <TextField control={control} name="windowDays" label="Margem (dias)" type="number" min={0} max={15} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SelectField control={control} name="categoryId" label="Categoria" description="Aplicada às ocorrências sem categoria.">
            <option value="">Nenhuma</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <SelectField control={control} name="accountId" label="Conta">
            <option value="">Qualquer conta</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </SelectField>
        </div>

        <TextField
          control={control}
          name="startDate"
          label="Desde"
          type="date"
          className="w-44"
          description="Meses antes disso não contam como faltando."
        />
      </FieldGroup>

      {rootError && <FieldError>{rootError}</FieldError>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
