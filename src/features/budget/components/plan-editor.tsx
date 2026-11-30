"use client";

import { ChevronDown } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { parseMoney, toReais } from "@/lib/money";
import { removeBudgetLine, setBudgetAmount } from "../actions";
import type { BudgetKey } from "../schema";

/** An amount in R$ saved on blur or Enter (Escape puts it back). */
export function AmountInput({
  budgetKey,
  label,
  cents,
  className = "w-28",
}: {
  budgetKey: BudgetKey;
  label: string;
  cents: number;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function commit() {
    if (draft === null) return;
    let value: number;
    try {
      value = Math.abs(parseMoney(draft || "0", ","));
    } catch {
      return setError("Valor inválido");
    }
    setDraft(null);
    setError(null);
    if (value === cents) return;
    startTransition(async () => {
      const result = await setBudgetAmount(budgetKey, value);
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <span className="inline-flex flex-col items-end">
      <label
        className={`inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30 ${error ? "border-destructive" : "border-input"}`}
      >
        <span className="text-muted-foreground">R$</span>
        <input
          inputMode="decimal"
          aria-label={label}
          aria-invalid={error !== null}
          disabled={pending}
          value={draft ?? toReais(cents)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
            if (e.key === "Escape") {
              setDraft(null);
              setError(null);
            }
          }}
          className={`bg-transparent text-right tabular-nums outline-none ${className}`}
        />
      </label>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

/** Removes a stored amount: a month's adjustment goes back to the default (or to the calculated one). */
export function ResetLine({ budgetKey, children }: { budgetKey: BudgetKey; children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="text-primary hover:underline disabled:opacity-50"
      onClick={() => startTransition(async () => void (await removeBudgetLine(budgetKey)))}
    >
      {children}
    </button>
  );
}

/**
 * The month strip: the Renda and Fixos tiles open their panel under the tiles, one at a time. The
 * other tiles come from the server as they are.
 */
export function PlanStrip({
  income,
  incomePanel,
  fixed,
  rest,
  bar,
  panel,
}: {
  income: ReactNode;
  incomePanel: ReactNode;
  fixed: ReactNode;
  rest: ReactNode;
  bar: ReactNode;
  panel: ReactNode;
}) {
  const [open, setOpen] = useState<"income" | "fixed" | null>(null);
  const toggle = (which: "income" | "fixed") => setOpen(open === which ? null : which);
  return (
    <section aria-label="Resumo do mês" className="card">
      <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
        <button
          type="button"
          aria-expanded={open === "income"}
          aria-controls="plan-income"
          onClick={() => toggle("income")}
          className="rounded-lg px-2.5 py-2 text-left hover:bg-muted aria-expanded:bg-brand-soft"
        >
          {income}
          <span className="sr-only">{open === "income" ? "Esconder" : "Mostrar"} a renda</span>
        </button>
        <Op>−</Op>
        <button
          type="button"
          aria-expanded={open === "fixed"}
          aria-controls="plan-fixed"
          onClick={() => toggle("fixed")}
          className="rounded-lg px-2.5 py-2 text-left hover:bg-muted aria-expanded:bg-brand-soft"
        >
          {fixed}
          <span className="sr-only">{open === "fixed" ? "Esconder" : "Mostrar"} os fixos</span>
        </button>
        {rest}
      </div>
      {bar}
      <div id="plan-income" hidden={open !== "income"} className="mt-4 border-t border-divider pt-1">
        {incomePanel}
      </div>
      <div id="plan-fixed" hidden={open !== "fixed"} className="mt-4 border-t border-divider pt-1">
        {panel}
      </div>
    </section>
  );
}

export function Op({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden className="hidden self-center text-lg text-faint lg:block">
      {children}
    </span>
  );
}

export function Chevron() {
  return <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />;
}

/** "+ teto" beside a category without one: starts it at the recent average, rounded up to R$ 10. */
export function AddCapButton({ budgetKey, cents, name }: { budgetKey: BudgetKey; cents: number; name: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      title={`Criar teto para ${name}`}
      className="text-xs text-primary hover:underline disabled:opacity-50"
      onClick={() => startTransition(async () => void (await setBudgetAmount(budgetKey, Math.max(1000, Math.ceil(cents / 1000) * 1000))))}
    >
      + teto
    </button>
  );
}
