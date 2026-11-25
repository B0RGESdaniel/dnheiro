"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { parseMoney } from "@/lib/money";
import type { ActionResult } from "../actions";
import type { RecurringInput } from "../schema";

type Option = { id: string; name: string };

type Props = {
  defaults: RecurringInput;
  accounts: Option[];
  categories: Option[];
  submitLabel: string;
  /** Shown under the title, e.g. how many occurrences will be linked. */
  note?: string;
  onSubmit: (input: RecurringInput) => Promise<ActionResult>;
  /** After a successful save. */
  onDone: () => void;
  onCancel: () => void;
};

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const toReais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export function RecurringForm({ defaults, accounts, categories, submitLabel, note, onSubmit, onDone, onCancel }: Props) {
  const [values, setValues] = useState(defaults);
  const [amount, setAmount] = useState(toReais(defaults.expectedAmount));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof RecurringInput>(key: K, value: RecurringInput[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    let expectedAmount: number;
    try {
      expectedAmount = Math.abs(parseMoney(amount, ","));
    } catch {
      return setError("Valor inválido");
    }
    setError(null);
    startTransition(async () => {
      const result = await onSubmit({ ...values, expectedAmount });
      if (!result.ok) return setError(result.message);
      onDone();
    });
  }

  const label = "space-y-1 text-sm";
  const caption = "text-xs text-zinc-500";

  return (
    <form onSubmit={submit} className="space-y-4">
      {note && <p className="text-sm text-zinc-600">{note}</p>}

      <label className={`${label} block`}>
        <span>Nome</span>
        <input className="input" value={values.name} onChange={(e) => set("name", e.target.value)} required />
      </label>

      <div className="grid grid-cols-[8rem_1fr] gap-3">
        <label className={label}>
          <span>Reconhecer por</span>
          <select
            className="input"
            value={values.matchType}
            onChange={(e) => set("matchType", e.target.value as RecurringInput["matchType"])}
          >
            <option value="contains">Contém</option>
            <option value="regex">Regex</option>
          </select>
        </label>
        <label className={label}>
          <span>Padrão na descrição</span>
          <input className="input font-mono" value={values.pattern} onChange={(e) => set("pattern", e.target.value)} required />
        </label>
      </div>

      <div className="grid grid-cols-[7rem_1fr_1fr] gap-3">
        <label className={label}>
          <span>Tipo</span>
          <select
            className="input"
            value={values.direction}
            onChange={(e) => set("direction", e.target.value as RecurringInput["direction"])}
          >
            <option value="out">Saída</option>
            <option value="in">Entrada</option>
          </select>
        </label>
        <label className={label}>
          <span>Valor esperado (R$)</span>
          <input className="input tabular-nums" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label className={label}>
          <span>Variação aceita (%)</span>
          <input
            className="input tabular-nums"
            type="number"
            min={0}
            max={100}
            value={values.tolerancePct}
            onChange={(e) => set("tolerancePct", Number(e.target.value))}
          />
          <span className={caption}>0 para assinaturas; ~30 para contas como luz.</span>
        </label>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <label className={label}>
          <span>Repete</span>
          <select
            className="input"
            value={values.cadence}
            onChange={(e) => {
              const cadence = e.target.value as RecurringInput["cadence"];
              setValues((v) => ({ ...v, cadence, month: cadence === "yearly" ? (v.month ?? 1) : null }));
            }}
          >
            <option value="monthly">Todo mês</option>
            <option value="yearly">Todo ano</option>
          </select>
        </label>
        {values.cadence === "yearly" && (
          <label className={label}>
            <span>Mês</span>
            <select className="input" value={values.month ?? 1} onChange={(e) => set("month", Number(e.target.value))}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={label}>
          <span>Dia</span>
          <input
            className="input tabular-nums"
            type="number"
            min={1}
            max={31}
            value={values.day}
            onChange={(e) => set("day", Number(e.target.value))}
          />
        </label>
        <label className={label}>
          <span>Margem (dias)</span>
          <input
            className="input tabular-nums"
            type="number"
            min={0}
            max={15}
            value={values.windowDays}
            onChange={(e) => set("windowDays", Number(e.target.value))}
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          <span>Categoria</span>
          <select className="input" value={values.categoryId ?? ""} onChange={(e) => set("categoryId", e.target.value || null)}>
            <option value="">Nenhuma</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span className={caption}>Aplicada às ocorrências sem categoria.</span>
        </label>
        <label className={label}>
          <span>Conta</span>
          <select className="input" value={values.accountId ?? ""} onChange={(e) => set("accountId", e.target.value || null)}>
            <option value="">Qualquer conta</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className={`${label} block`}>
        <span>Desde</span>
        <input className="input w-44" type="date" value={values.startDate} onChange={(e) => set("startDate", e.target.value)} />
        <span className={caption}>Meses antes disso não contam como faltando.</span>
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}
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
