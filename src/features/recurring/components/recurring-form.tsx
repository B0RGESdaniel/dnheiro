"use client";

import { useFieldArray, useWatch } from "react-hook-form";
import { SelectField, TextField } from "@/components/form-fields";
import { FormFooter } from "@/components/form-footer";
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
    <form onSubmit={submit} className="space-y-6">
      {note && <p className="text-sm text-soft">{note}</p>}

      <FieldGroup className="gap-6">
        <TextField control={control} name="name" label="Nome" />

        <fieldset className="space-y-3">
          <legend className="mb-3 text-sm font-medium">Cobranças por período</legend>
          {charges.fields.map((field, i) => (
            <div key={field.id} className={`space-y-3 ${i > 0 ? "border-t pt-4" : ""}`}>
              <div className="grid grid-cols-[8rem_1fr] items-start gap-3">
                <SelectField control={control} name={`charges.${i}.matchType`} label="Reconhecer" options={MATCH_TYPES} />
                <TextField control={control} name={`charges.${i}.pattern`} label="Padrão na descrição" className="font-mono" />
              </div>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <TextField control={control} name={`charges.${i}.expectedAmount`} label="Valor (R$)" inputMode="decimal" className="tabular-nums" />
                <TextField control={control} name={`charges.${i}.tolerancePct`} label="Variação %" type="number" min={0} max={100} />
                {charges.fields.length > 1 ? (
                  <Button type="button" variant="ghost" size="sm" className="justify-self-start text-negative max-sm:col-span-2 max-sm:-ml-2.5" onClick={() => charges.remove(i)}>
                    Remover
                  </Button>
                ) : (
                  <span className="max-sm:hidden" />
                )}
              </div>
            </div>
          ))}
          {chargesError && <FieldError>{chargesError}</FieldError>}
          {charges.fields.length < MAX_CHARGES && (
            <Button type="button" variant="outline" size="sm" onClick={addCharge}>
              Adicionar cobrança
            </Button>
          )}
        </fieldset>

        <div className={`grid gap-3 ${cadence === "yearly" ? "grid-cols-4" : "grid-cols-3"}`}>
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
          <TextField control={control} name="startDate" label="Desde" type="date" />
        </div>
      </FieldGroup>

      {rootError && <FieldError>{rootError}</FieldError>}
      <FormFooter onCancel={onCancel}>
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : submitLabel}
        </Button>
      </FormFooter>
    </form>
  );
}
