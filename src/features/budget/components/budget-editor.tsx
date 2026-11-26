"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatBRL, parseMoney, toReais } from "@/lib/money";
import {
  applyModel,
  removeBudgetLine,
  removeBudgetShare,
  setBudgetAmount,
  setBudgetShare,
  type ActionResult,
} from "../actions";
import { shareBpOf, shareOf, type BudgetGroup, type BudgetModel } from "../budget";
import type { BudgetKey, ShareKey } from "../schema";

/** Rounds up to R$ 10, for suggested caps. */
const roundUp = (cents: number) => Math.ceil(cents / 1000) * 1000;

/** Basis points as "15" or "12,5". */
function formatPct(bp: number): string {
  return (bp / 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

/** "15", "12,5" or "12.5" into basis points; null when it isn't a number in 0–100. */
function parsePct(text: string): number | null {
  const value = Number(text.trim().replace("%", "").replace(",", "."));
  if (!Number.isFinite(value) || value < 0 || value > 100) return null;
  return Math.round(value * 100);
}

function useRun() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.message);
    });
  }
  return { pending, error, run };
}

type MoneyPercentProps = {
  label: string;
  /** Current value in cents. */
  cents: number;
  /** Expected income (cents): the base of the percentage. Without it, only R$ can be typed. */
  income: number;
  /** Saves; receives both forms, the caller stores the one it keeps. */
  onCommit: (value: { cents: number; bp: number }) => void;
  disabled?: boolean;
};

/** An amount typed either in R$ or in % of the income; typing one updates the other. */
export function MoneyPercentInput({ label, cents, income, onCommit, disabled = false }: MoneyPercentProps) {
  // While typing, the edited field keeps the raw text and the other one follows it.
  const [draft, setDraft] = useState<{ field: "money" | "pct"; text: string } | null>(null);
  const [invalid, setInvalid] = useState(false);

  function parseDraft(): { cents: number; bp: number } | null {
    if (!draft) return null;
    if (draft.field === "pct") {
      const bp = parsePct(draft.text || "0");
      return bp === null ? null : { cents: shareOf(income, bp), bp };
    }
    try {
      const value = Math.abs(parseMoney(draft.text || "0", ","));
      return { cents: value, bp: shareBpOf(income, value) };
    } catch {
      return null;
    }
  }

  const parsed = parseDraft();
  const shownCents = parsed?.cents ?? cents;
  const money = draft?.field === "money" ? draft.text : toReais(shownCents);
  const pct = draft?.field === "pct" ? draft.text : income > 0 ? formatPct(parsed?.bp ?? shareBpOf(income, cents)) : "";

  function commit() {
    if (!draft) return;
    if (!parsed) return setInvalid(true);
    setDraft(null);
    setInvalid(false);
    if (parsed.cents !== cents || draft.field === "pct") onCommit(parsed);
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    }
    if (e.key === "Escape") {
      setDraft(null);
      setInvalid(false);
    }
  };
  const border = invalid ? "border-red-500" : "";

  return (
    <span className="inline-flex items-center gap-2">
      <label className="flex items-center gap-1">
        <span className="text-zinc-500">R$</span>
        <input
          inputMode="decimal"
          aria-label={`${label} em reais`}
          aria-invalid={invalid}
          disabled={disabled}
          value={money}
          onChange={(e) => setDraft({ field: "money", text: e.target.value })}
          onBlur={commit}
          onKeyDown={onKeyDown}
          className={`input w-28 py-1 text-right tabular-nums ${border}`}
        />
      </label>
      <label className="flex items-center gap-1">
        <input
          inputMode="decimal"
          aria-label={`${label} em % da renda`}
          aria-invalid={invalid}
          disabled={disabled || income <= 0}
          value={pct}
          onChange={(e) => setDraft({ field: "pct", text: e.target.value })}
          onBlur={commit}
          onKeyDown={onKeyDown}
          className={`input w-16 py-1 text-right tabular-nums ${border}`}
        />
        <span className="text-zinc-500">%</span>
      </label>
    </span>
  );
}

/** Where edits go: the default (month null) or the month being viewed. */
type Target = { target: string | null };

export function IncomeInput({ target, cents, reference }: Target & { cents: number; reference: number | null }) {
  const { pending, error, run } = useRun();
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const key: BudgetKey = { month: target, kind: "income", categoryId: null };

  function commit() {
    if (draft === null) return;
    try {
      const value = Math.abs(parseMoney(draft || "0", ","));
      setDraft(null);
      setInvalid(false);
      if (value !== cents) run(() => setBudgetAmount(key, value));
    } catch {
      setInvalid(true);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-1">
        <span className="text-zinc-500">R$</span>
        <input
          inputMode="decimal"
          aria-label="Renda esperada em reais"
          aria-invalid={invalid}
          disabled={pending}
          value={draft ?? toReais(cents)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), commit())}
          className={`input w-36 text-right text-base tabular-nums ${invalid ? "border-red-500" : ""}`}
        />
      </label>
      {reference !== null && (
        <span className="text-zinc-500">
          Mediana das entradas nos últimos 6 meses: {formatBRL(reference)}
          {reference !== cents && (
            <Button
              type="button"
              size="sm"
              variant="link"
              disabled={pending}
              onClick={() => run(() => setBudgetAmount(key, reference))}
            >
              usar
            </Button>
          )}
        </span>
      )}
      {error && <span className="text-red-600">{error}</span>}
    </div>
  );
}

export function ShareInput({ target, group, label, bp, income }: Target & { group: BudgetGroup; label: string; bp: number | null; income: number }) {
  const { pending, error, run } = useRun();
  const key: ShareKey = { month: target, group };
  return (
    <>
      <MoneyPercentInput
        label={label}
        cents={bp === null ? 0 : shareOf(income, bp)}
        income={income}
        disabled={pending}
        onCommit={({ bp: next }) => run(() => setBudgetShare(key, next))}
      />
      {error && <span className="block text-xs text-red-600">{error}</span>}
    </>
  );
}

export function CapInput({ target, categoryId, label, cents, income }: Target & { categoryId: string; label: string; cents: number; income: number }) {
  const { pending, error, run } = useRun();
  const key: BudgetKey = { month: target, kind: "cap", categoryId };
  return (
    <>
      <MoneyPercentInput
        label={label}
        cents={cents}
        income={income}
        disabled={pending}
        onCommit={({ cents: next }) => run(() => setBudgetAmount(key, next))}
      />
      {error && <span className="block text-xs text-red-600">{error}</span>}
    </>
  );
}

/** "só em dezembro · padrão R$ X · voltar ao padrão" next to a value the month adjusts. */
export function MonthBadge({
  month,
  monthLabel,
  defaultText,
  reset,
}: {
  month: string;
  monthLabel: string;
  /** The default's value, formatted; null when the month has its own without a default. */
  defaultText: string | null;
  reset: { kind: "share"; group: BudgetGroup } | { kind: "line"; key: Omit<BudgetKey, "month"> };
}) {
  const { pending, run } = useRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 rounded bg-sky-50 px-1.5 py-0.5 text-xs text-sky-800">
      só em {monthLabel}
      {defaultText !== null && (
        <>
          <span>· padrão {defaultText}</span>
          <button
            type="button"
            disabled={pending}
            className="underline"
            onClick={() =>
              run(() =>
                reset.kind === "share"
                  ? removeBudgetShare({ month, group: reset.group })
                  : removeBudgetLine({ ...reset.key, month }),
              )
            }
          >
            voltar ao padrão
          </button>
        </>
      )}
    </span>
  );
}

export function ModelButtons({
  target,
  models,
  current,
  income,
}: Target & { models: BudgetModel[]; current: Record<BudgetGroup, number | null>; income: number }) {
  const { pending, error, run } = useRun();
  const matches = (model: BudgetModel) => (Object.keys(model.shares) as BudgetGroup[]).every((g) => current[g] === model.shares[g]);
  const describe = (model: BudgetModel) =>
    `Fixas ${formatPct(model.shares.fixed)}% · Variáveis ${formatPct(model.shares.variable)}% · Guardar ${formatPct(model.shares.save)}% · Investir ${formatPct(model.shares.invest)}%`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {models.map((model) => (
          <Button
            key={model.id}
            type="button"
            size="sm"
            variant={matches(model) ? "default" : "outline"}
            disabled={pending || matches(model)}
            title={describe(model)}
            onClick={() => {
              const amounts =
                income > 0
                  ? `\n\nCom a renda de ${formatBRL(income)}: guardar ${formatBRL(shareOf(income, model.shares.save))}, investir ${formatBRL(shareOf(income, model.shares.invest))}.`
                  : "";
              if (!window.confirm(`Aplicar o modelo ${model.label}?\n${describe(model)}${amounts}`)) return;
              run(() => applyModel(target, model.shares));
            }}
          >
            {model.label} {formatPct(model.shares.fixed)}/{formatPct(model.shares.variable)}/{formatPct(model.shares.save)}/
            {formatPct(model.shares.invest)}
          </Button>
        ))}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function AddCap({
  target,
  categories,
}: Target & { categories: { id: string; name: string; average: number; committed: number }[] }) {
  const { pending, error, run } = useRun();
  const [categoryId, setCategoryId] = useState("");
  const chosen = categories.find((c) => c.id === categoryId);
  // The cap covers the whole category: its day-to-day average plus what is already committed this month.
  const suggestion = chosen ? roundUp(chosen.average + chosen.committed) : 0;

  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!chosen) return;
        run(() => setBudgetAmount({ month: target, kind: "cap", categoryId: chosen.id }, suggestion));
        setCategoryId("");
      }}
    >
      <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input w-56" aria-label="Categoria">
        <option value="">Adicionar teto para…</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline" size="sm" disabled={!chosen || pending}>
        Adicionar{chosen ? ` com ${formatBRL(suggestion)}` : ""}
      </Button>
      {chosen && (
        <span className="text-xs text-zinc-500">
          média de 3 meses {formatBRL(chosen.average)}
          {chosen.committed > 0 && ` + ${formatBRL(chosen.committed)} de parcelas e recorrentes no mês`}
        </span>
      )}
      {error && <span className="text-red-600">{error}</span>}
    </form>
  );
}

export function RemoveCap({ target, categoryId, name }: Target & { categoryId: string; name: string }) {
  const { pending, run } = useRun();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="text-red-600"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(`Remover o teto de ${name}${target === null ? " (de todos os meses)" : ""}?`)) return;
        run(() => removeBudgetLine({ month: target, kind: "cap", categoryId }));
      }}
    >
      Remover
    </Button>
  );
}
