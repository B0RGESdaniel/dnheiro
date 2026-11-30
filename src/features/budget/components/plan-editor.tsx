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

type Panel = "carry" | "income" | "fixed";

/**
 * The month strip: the Vindo de, Renda and Fixos tiles open their panel under the tiles, one at a
 * time. The other tiles come from the server as they are.
 */
export function PlanStrip({
  carry,
  income,
  fixed,
  rest,
  bar,
}: {
  /** Absent for months too far ahead to know. */
  carry?: { tile: ReactNode; panel: ReactNode };
  income: { tile: ReactNode; panel: ReactNode };
  fixed: { tile: ReactNode; panel: ReactNode };
  rest: ReactNode;
  bar: ReactNode;
}) {
  const [open, setOpen] = useState<Panel | null>(null);
  const panels: [Panel, ReactNode][] = [
    ["carry", carry?.panel],
    ["income", income.panel],
    ["fixed", fixed.panel],
  ];
  const toggle = (which: Panel, tile: ReactNode, what: string) => (
    <button
      type="button"
      aria-expanded={open === which}
      aria-controls={`plan-${which}`}
      onClick={() => setOpen(open === which ? null : which)}
      className="rounded-lg px-2.5 py-2 text-left hover:bg-muted aria-expanded:bg-brand-soft"
    >
      {tile}
      <span className="sr-only">
        {open === which ? "Esconder" : "Mostrar"} {what}
      </span>
    </button>
  );
  return (
    <section aria-label="Resumo do mês" className="card">
      <div
        className={`grid grid-cols-2 gap-1.5 ${carry ? "lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr]" : "lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]"}`}
      >
        {carry && (
          <>
            {toggle("carry", carry.tile, "o que veio do mês anterior")}
            <Op>+</Op>
          </>
        )}
        {toggle("income", income.tile, "a renda")}
        <Op>−</Op>
        {toggle("fixed", fixed.tile, "os fixos")}
        {rest}
      </div>
      {bar}
      {panels.map(
        ([key, panel]) =>
          panel && (
            <div key={key} id={`plan-${key}`} hidden={open !== key} className="mt-4 border-t border-divider pt-1">
              {panel}
            </div>
          ),
      )}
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

/** Sets a fund's amount for the month to take what came from the month before. */
export function SaveCarryButton({ budgetKey, cents, children }: { budgetKey: BudgetKey; cents: number; children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="text-primary hover:underline disabled:opacity-50"
      onClick={() => startTransition(async () => void (await setBudgetAmount(budgetKey, cents)))}
    >
      {children}
    </button>
  );
}
