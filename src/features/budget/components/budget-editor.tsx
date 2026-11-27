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
  setCategoryPriority,
  type ActionResult,
} from "../actions";
import { BUDGET_GROUPS, shareBpOf, shareOf, type BudgetGroup, type BudgetModel, type SpendingGroup } from "../budget";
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
  const border = invalid ? "border-destructive" : "";

  return (
    <span className="inline-flex items-center gap-2">
      <label className="flex items-center gap-1">
        <span className="text-muted-foreground">R$</span>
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
        <span className="text-muted-foreground">%</span>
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
  const key: BudgetKey = { month: target, kind: "income", categoryId: null, reserveId: null };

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
        <span className="text-muted-foreground">R$</span>
        <input
          inputMode="decimal"
          aria-label="Renda esperada em reais"
          aria-invalid={invalid}
          disabled={pending}
          value={draft ?? toReais(cents)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), commit())}
          className={`input w-36 text-right text-base tabular-nums ${invalid ? "border-destructive" : ""}`}
        />
      </label>
      {reference !== null && (
        <span className="text-muted-foreground">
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
      {error && <span className="text-destructive">{error}</span>}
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
      {error && <span className="block text-xs text-destructive">{error}</span>}
    </>
  );
}

export function CapInput({ target, categoryId, label, cents, income }: Target & { categoryId: string; label: string; cents: number; income: number }) {
  const { pending, error, run } = useRun();
  const key: BudgetKey = { month: target, kind: "cap", categoryId, reserveId: null };
  return (
    <>
      <MoneyPercentInput
        label={label}
        cents={cents}
        income={income}
        disabled={pending}
        onCommit={({ cents: next }) => run(() => setBudgetAmount(key, next))}
      />
      {error && <span className="block text-xs text-destructive">{error}</span>}
    </>
  );
}

/** A reserve's monthly amount, in R$ or % of the income; "usar sugestão" puts back what its goal needs. */
export function ReserveLineInput({
  target,
  reserveId,
  label,
  cents,
  suggested,
  income,
}: Target & { reserveId: string; label: string; cents: number; suggested: number; income: number }) {
  const { pending, error, run } = useRun();
  const key: BudgetKey = { month: target, kind: "reserve", categoryId: null, reserveId };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <MoneyPercentInput
        label={label}
        cents={cents}
        income={income}
        disabled={pending}
        onCommit={({ cents: next }) => run(() => setBudgetAmount(key, next))}
      />
      {suggested > 0 && suggested !== cents && (
        <Button type="button" size="sm" variant="link" disabled={pending} onClick={() => run(() => setBudgetAmount(key, suggested))}>
          usar {formatBRL(suggested)}
        </Button>
      )}
      {error && <span className="block text-xs text-destructive">{error}</span>}
    </span>
  );
}

/** Sets a cap to the suggested lower amount. */
export function UseSuggestion({ target, categoryId, cents }: Target & { categoryId: string; cents: number }) {
  const { pending, run } = useRun();
  return (
    <Button
      type="button"
      size="sm"
      variant="link"
      className="h-auto p-0 text-xs"
      disabled={pending}
      onClick={() => run(() => setBudgetAmount({ month: target, kind: "cap", categoryId, reserveId: null }, cents))}
    >
      usar {formatBRL(cents)}
    </Button>
  );
}

const GROUP_SHORT: Record<SpendingGroup, string> = { essential: "Essencial", lifestyle: "Estilo de vida" };

/** Moves a category between Essenciais and Estilo de vida (for every month). */
export function PrioritySelect({ categoryId, name, group }: { categoryId: string; name: string; group: SpendingGroup }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <select
        aria-label={`Grupo de ${name}`}
        value={group}
        disabled={pending}
        onChange={(e) => run(() => setCategoryPriority(categoryId, e.target.value === "essential" ? 3 : 4))}
        className="input h-7 w-32 py-0 text-xs"
      >
        {(["essential", "lifestyle"] as const).map((g) => (
          <option key={g} value={g}>
            {GROUP_SHORT[g]}
          </option>
        ))}
      </select>
      {error && <span className="block text-xs text-destructive">{error}</span>}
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
    <span className="inline-flex flex-wrap items-center gap-x-2 rounded bg-info-soft px-1.5 py-0.5 text-xs text-info">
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
  labels,
}: Target & { models: BudgetModel[]; current: Record<BudgetGroup, number | null>; income: number; labels: Record<BudgetGroup, string> }) {
  const { pending, error, run } = useRun();
  const matches = (model: BudgetModel) => BUDGET_GROUPS.every((g) => current[g] === model.shares[g]);
  const describe = (model: BudgetModel) => BUDGET_GROUPS.map((g) => `${labels[g]} ${formatPct(model.shares[g])}%`).join(" · ");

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
                  ? `\n\nCom a renda de ${formatBRL(income)}: reservas ${formatBRL(shareOf(income, model.shares.reserves))}, investir ${formatBRL(shareOf(income, model.shares.invest))}.`
                  : "";
              if (!window.confirm(`Aplicar o modelo ${model.label}?\n${describe(model)}${amounts}`)) return;
              run(() => applyModel(target, model.shares));
            }}
          >
            {model.label} {BUDGET_GROUPS.map((g) => formatPct(model.shares[g])).join("/")}
          </Button>
        ))}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function AddCap({
  target,
  categories,
}: Target & { categories: { id: string; name: string; average: number; installments: number }[] }) {
  const { pending, error, run } = useRun();
  const [categoryId, setCategoryId] = useState("");
  const chosen = categories.find((c) => c.id === categoryId);
  // The cap covers the day-to-day average plus the month's installments (recurring items are in Fixos).
  const suggestion = chosen ? roundUp(chosen.average + chosen.installments) : 0;

  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!chosen) return;
        run(() => setBudgetAmount({ month: target, kind: "cap", categoryId: chosen.id, reserveId: null }, suggestion));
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
        <span className="text-xs text-muted-foreground">
          média de 3 meses {formatBRL(chosen.average)}
          {chosen.installments > 0 && ` + ${formatBRL(chosen.installments)} de parcelas no mês`}
        </span>
      )}
      {error && <span className="text-destructive">{error}</span>}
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
      className="text-destructive"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(`Remover o teto de ${name}${target === null ? " (de todos os meses)" : ""}?`)) return;
        run(() => removeBudgetLine({ month: target, kind: "cap", categoryId, reserveId: null }));
      }}
    >
      Remover
    </Button>
  );
}
