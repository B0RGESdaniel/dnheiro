"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatIsoDate, type IsoDate } from "@/lib/dates";
import { formatBRL, parseMoney, toReais } from "@/lib/money";
import { resetSalaryExtras, saveSalaryExtras } from "../actions";
import { salaryExtraEntries, SPLIT_DAYS, type VacationSplit, type YearConfig } from "../extras";
import type { SalaryExtrasYear } from "../queries";

/** Cents from typed R$; null when empty or not a number. */
function cents(text: string): number | null {
  if (text.trim() === "") return null;
  try {
    return Math.abs(parseMoney(text, ","));
  } catch {
    return null;
  }
}

type Draft = {
  salary: string;
  /** "" = no vacation. */
  split: VacationSplit | "";
  starts: [string, string];
  /** "" = no advance; "0" / "1" = the period carrying it. */
  advance: string;
  installments: string[];
  /** Typed amounts by entry key ("vacation:0", "advance", "thirteenth:1"). */
  amounts: Record<string, string>;
};

function draftOf(config: SalaryExtrasYear): Draft {
  const amounts: Record<string, string> = {};
  config.vacation?.periods.forEach((p, i) => {
    if (p.amount !== undefined) amounts[`vacation:${i}`] = toReais(p.amount);
  });
  if (config.vacation?.advanceAmount !== undefined) amounts.advance = toReais(config.vacation.advanceAmount);
  config.thirteenth.installments.forEach((inst, i) => {
    if (inst.amount !== undefined) amounts[`thirteenth:${i}`] = toReais(inst.amount);
  });
  return {
    salary: config.salaryBase === null ? "" : toReais(config.salaryBase),
    split: config.vacation?.split ?? "",
    starts: [config.vacation?.periods[0]?.start ?? "", config.vacation?.periods[1]?.start ?? ""],
    advance: config.vacation?.advance13thOnPeriod === undefined ? "" : String(config.vacation.advance13thOnPeriod),
    installments: config.thirteenth.installments.map((i) => i.date),
    amounts,
  };
}

/** The configuration the draft describes; vacation only when both periods have a date. */
function configOf(draft: Draft): YearConfig {
  const typed = (key: string) => cents(draft.amounts[key] ?? "") ?? undefined;
  const vacation =
    draft.split !== "" && draft.starts.every((s) => s !== "")
      ? {
          split: draft.split,
          periods: draft.starts.map((start, i) => ({ start: start as IsoDate, days: SPLIT_DAYS[draft.split as VacationSplit][i]!, amount: typed(`vacation:${i}`) })),
          advance13thOnPeriod: draft.advance === "" ? undefined : Number(draft.advance),
          advanceAmount: draft.advance === "" ? undefined : typed("advance"),
        }
      : null;
  return {
    vacation,
    thirteenth: { installments: draft.installments.map((date, i) => ({ date: date as IsoDate, amount: typed(`thirteenth:${i}`) })) },
  };
}

/** A year's 13th and vacations, with the entries they'll add to the forecast. */
export function SalaryExtrasEditor({ config, salaryEstimate }: { config: SalaryExtrasYear; salaryEstimate: number }) {
  const [draft, setDraft] = useState(() => draftOf(config));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<Draft>) => {
    setSaved(false);
    setDraft((d) => ({ ...d, ...patch }));
  };

  const salary = cents(draft.salary) ?? salaryEstimate;
  const current = configOf(draft);
  const entries = salary > 0 ? salaryExtraEntries(salary, current) : [];
  const year = config.year;

  function setAdvance(advance: string) {
    // With an advance, the 13th's first half comes with the vacation: one installment is left.
    const last = draft.installments.at(-1) ?? `${year}-12-20`;
    set({ advance, installments: advance === "" ? (draft.installments.length === 1 ? [`${year}-11-30`, last] : draft.installments) : [last] });
  }

  function save() {
    setError(null);
    if (draft.split !== "" && current.vacation === null) return setError("Informe o início dos dois períodos de férias");
    const typedSalary = cents(draft.salary);
    if (draft.salary.trim() !== "" && typedSalary === null) return setError("Salário inválido");
    startTransition(async () => {
      const result = await saveSalaryExtras({ year, salaryBase: typedSalary, ...current });
      if (result.ok) setSaved(true);
      else setError(result.message);
    });
  }

  return (
    <div className={`space-y-4 text-sm ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-end gap-4">
        <label className="space-y-1">
          <span className="block font-medium">Salário líquido</span>
          <span className="flex items-center gap-1">
            <span className="text-muted-foreground">R$</span>
            <input
              value={draft.salary}
              onChange={(e) => set({ salary: e.target.value })}
              placeholder={toReais(salaryEstimate)}
              inputMode="decimal"
              className="input w-32 text-right tabular-nums"
            />
          </span>
        </label>
        <label className="space-y-1">
          <span className="block font-medium">Férias</span>
          <select
            value={draft.split}
            onChange={(e) => set({ split: e.target.value as Draft["split"], advance: e.target.value === "" ? "" : draft.advance })}
            className="input w-36"
          >
            <option value="">Sem férias</option>
            {(Object.keys(SPLIT_DAYS) as VacationSplit[]).map((split) => (
              <option key={split} value={split}>
                {split} dias
              </option>
            ))}
          </select>
        </label>
        {draft.split !== "" &&
          SPLIT_DAYS[draft.split].map((days, i) => (
            <label key={i} className="space-y-1">
              <span className="block font-medium">
                {i + 1}º período ({days} dias)
              </span>
              <input
                type="date"
                value={draft.starts[i]}
                onChange={(e) => set({ starts: (i === 0 ? [e.target.value, draft.starts[1]] : [draft.starts[0], e.target.value]) as Draft["starts"] })}
                className="input w-40"
              />
            </label>
          ))}
        {draft.split !== "" && (
          <label className="space-y-1">
            <span className="block font-medium">Adiantamento do 13º</span>
            <select value={draft.advance} onChange={(e) => setAdvance(e.target.value)} className="input w-40">
              <option value="">Não</option>
              <option value="0">No 1º período</option>
              <option value="1">No 2º período</option>
            </select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        {draft.installments.map((date, i) => (
          <label key={i} className="space-y-1">
            <span className="block font-medium">13º · {i + (draft.advance === "" ? 1 : 2)}ª parcela</span>
            <input
              type="date"
              value={date}
              onChange={(e) => set({ installments: draft.installments.map((d, n) => (n === i ? e.target.value : d)) })}
              className="input w-40"
            />
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {draft.salary.trim() === "" && <>Salário estimado pelo histórico: {formatBRL(salaryEstimate)}. </>}
        Férias entram só com o 1/3 a mais (o salário dos dias já está na estimativa), pago 2 dias antes do início. Os valores
        são aproximados; digite o valor certo quando souber.
      </p>
      {entries.length > 0 && (
        <ul className="divide-y divide-divider rounded-md border border-border px-3">
          {entries.map((entry) => (
            <li key={entry.key} className="flex flex-wrap items-center gap-3 py-1.5">
              <span className="w-24 text-muted-foreground tabular-nums">{formatIsoDate(entry.date)}</span>
              <span className="flex-1">{entry.name}</span>
              {entry.status === "estimated" && <span className="text-xs text-muted-foreground">estimado</span>}
              <span className="flex items-center gap-1">
                <span className="text-muted-foreground">R$</span>
                <input
                  value={draft.amounts[entry.key] ?? ""}
                  onChange={(e) => set({ amounts: { ...draft.amounts, [entry.key]: e.target.value } })}
                  placeholder={toReais(entry.amount)}
                  inputMode="decimal"
                  aria-label={`Valor de ${entry.name}`}
                  className="input w-28 py-1 text-right tabular-nums"
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={save} disabled={pending}>
          Salvar {year}
        </Button>
        {!config.isDefault && (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(`Voltar ${year} ao padrão (13º em 30/11 e 20/12, sem férias)?`)) return;
              startTransition(async () => {
                const result = await resetSalaryExtras(year);
                if (result.ok) setDraft(draftOf({ year, salaryBase: null, vacation: null, thirteenth: { installments: [{ date: `${year}-11-30` }, { date: `${year}-12-20` }] }, isDefault: true }));
                else setError(result.message);
              });
            }}
          >
            Voltar ao padrão
          </Button>
        )}
        {saved && <span className="text-positive">Salvo</span>}
        {config.isDefault && !saved && <span className="text-xs text-muted-foreground">usando o padrão</span>}
        {error && <span className="text-destructive">{error}</span>}
      </div>
    </div>
  );
}
