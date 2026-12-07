"use client";

import { useFieldArray, useWatch } from "react-hook-form";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { FieldError, FieldGroup } from "@/components/ui/field";
import type { ActionResult } from "@/lib/action-result";
import { useActionForm } from "@/lib/use-action-form";
import { MAX_CHARGES, recurringFormSchema, toRecurringFormValues, type RecurringInput } from "../schema";

type Option = { id: string; name: string; color?: string };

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

const MATCH_TYPES = [
  { value: "contains", label: "Contém" },
  { value: "regex", label: "Regex" },
];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function RecurringForm({ defaults, accounts, categories, submitLabel, note, onSubmit, onDone, onCancel }: Props) {
  const { form, submit, pending } = useActionForm({
    schema: recurringFormSchema,
    defaultValues: toRecurringFormValues(defaults),
    action: (_values, input) => onSubmit(input),
    onSuccess: onDone,
  });
  const control = form.control;
  const cadence = useWatch({ control, name: "cadence" });
  const charges = useFieldArray({ control, name: "charges" });
  const rootError = form.formState.errors.root?.message;
  const chargesError = form.formState.errors.charges?.root?.message ?? form.formState.errors.charges?.message;

  function addCharge() {
    const first = form.getValues("charges.0");
    // A sibling charge usually shares the pattern (same merchant), with its own amount.
    charges.append({ id: "", matchType: first?.matchType ?? "contains", pattern: first?.pattern ?? "", expectedAmount: "", tolerancePct: "0" });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {note && <p className="text-sm text-soft">{note}</p>}

      <FieldGroup className="gap-4">
        <TextField control={control} name="name" label="Nome" />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Cobranças por período</legend>
          {charges.fields.map((field, i) => (
            <div key={field.id} className="grid grid-cols-[6.5rem_1fr_7rem_5.5rem_auto] items-start gap-2">
              <SelectField control={control} name={`charges.${i}.matchType`} label="Reconhecer" options={MATCH_TYPES} />
              <TextField control={control} name={`charges.${i}.pattern`} label="Padrão na descrição" className="font-mono" />
              <TextField control={control} name={`charges.${i}.expectedAmount`} label="Valor (R$)" inputMode="decimal" className="tabular-nums" />
              <TextField control={control} name={`charges.${i}.tolerancePct`} label="Variação %" type="number" min={0} max={100} />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-6 text-negative"
                disabled={charges.fields.length === 1}
                onClick={() => charges.remove(i)}
                aria-label="Remover cobrança"
              >
                ×
              </Button>
            </div>
          ))}
          {chargesError && <FieldError>{chargesError}</FieldError>}
          <p className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex-1">
              Variação 0 para assinaturas; ~30 para contas como luz. Mais de uma cobrança quando o serviço cobra em partes
              no mesmo mês (ex.: valor e IOF).
            </span>
            {charges.fields.length < MAX_CHARGES && (
              <Button type="button" variant="outline" size="sm" onClick={addCharge}>
                Adicionar cobrança
              </Button>
            )}
          </p>
        </fieldset>

        <div className="grid grid-cols-3 gap-3">
          <SelectField
            control={control}
            name="cadence"
            label="Repete"
            options={[
              { value: "monthly", label: "Todo mês" },
              { value: "yearly", label: "Todo ano" },
            ]}
          />
          {cadence === "yearly" && (
            <SelectField control={control} name="month" label="Mês" options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} />
          )}
          <TextField control={control} name="day" label="Dia" type="number" min={1} max={31} />
          <TextField control={control} name="windowDays" label="Margem (dias)" type="number" min={0} max={15} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SelectField
            control={control}
            name="categoryId"
            label="Categoria"
            description="Aplicada às ocorrências sem categoria."
            noneLabel="Nenhuma"
            colored
            searchable
            options={categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
          />
          <SelectField
            control={control}
            name="accountId"
            label="Conta"
            noneLabel="Qualquer conta"
            options={accounts.map((a) => ({ value: a.id, label: a.name }))}
          />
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
