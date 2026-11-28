"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/money";
import { removeBudgetLine, setBudgetAmount, type ActionResult } from "../actions";
import type { BudgetKey } from "../schema";

/** Rounds up to R$ 10, for suggested caps. */
const roundUp = (cents: number) => Math.ceil(cents / 1000) * 1000;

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

type Target = { target: string | null };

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
  reset: { kind: "line"; key: Omit<BudgetKey, "month"> };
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
            onClick={() => run(() => removeBudgetLine({ ...reset.key, month }))}
          >
            voltar ao padrão
          </button>
        </>
      )}
    </span>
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
