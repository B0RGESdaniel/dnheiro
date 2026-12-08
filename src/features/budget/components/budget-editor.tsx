"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { parseMoney, toReais } from "@/lib/money";
import { removeCap, saveCap } from "../actions";
import type { BudgetValue } from "../budget";
import type { BudgetOwner } from "../schema";

/** Rounds up to R$ 10, for the suggested budget. */
const roundUp = (cents: number) => Math.ceil(cents / 1000) * 1000;

type BudgetEdit = {
  value: BudgetValue | null;
  suggestion: number;
  editing: boolean;
  text: string;
  error: string | null;
  pending: boolean;
  setText: (text: string) => void;
  start: () => void;
  cancel: () => void;
  save: () => void;
};

const BudgetEditContext = createContext<BudgetEdit | null>(null);

function useBudgetEdit(): BudgetEdit {
  const edit = useContext(BudgetEditContext);
  if (!edit) throw new Error("BudgetEditProvider is missing");
  return edit;
}

/**
 * The category's budget being edited, shared by the panel bar (Editar orçamento, then Cancelar and
 * Salvar) and the panel's top, where the figure turns into the input. Empty removes the budget. A
 * month with its own budget keeps it to that month; otherwise the default changes.
 */
export function BudgetEditProvider({
  month,
  owner,
  value,
  suggestion,
  children,
}: {
  month: string;
  owner: BudgetOwner;
  value: BudgetValue | null;
  /** The recent average, suggested when there is no budget yet. */
  suggestion: number;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function start() {
    setText(value ? toReais(value.amount) : "");
    setError(null);
    setEditing(true);
  }

  function save() {
    let cents: number;
    try {
      cents = text.trim() ? Math.abs(parseMoney(text, ",")) : 0;
    } catch {
      return setError("Valor inválido");
    }
    if (cents === (value?.amount ?? 0)) return setEditing(false);
    startTransition(async () => {
      const result =
        cents === 0 ? await removeCap({ month, owner }) : await saveCap({ month, owner, scope: value?.source === "month" ? "month" : "default" }, cents);
      if (result.ok) setEditing(false);
      else setError(result.message);
    });
  }

  return (
    <BudgetEditContext value={{ value, suggestion, editing, text, error, pending, setText, start, cancel: () => setEditing(false), save }}>
      {children}
    </BudgetEditContext>
  );
}

/** The panel bar: "Editar orçamento" beside `children` (the "⋯"); while editing, Cancelar and Salvar in its place. */
export function BudgetEditActions({ children }: { children: ReactNode }) {
  const { value, editing, pending, start, cancel, save } = useBudgetEdit();
  if (!editing)
    return (
      <>
        <Button variant="outline" size="sm" onClick={start}>
          {value ? "Editar orçamento" : "Criar orçamento"}
        </Button>
        {children}
      </>
    );
  return (
    <>
      <Button variant="outline" size="sm" disabled={pending} onClick={cancel}>
        Cancelar
      </Button>
      <Button size="sm" disabled={pending} onClick={save}>
        Salvar
      </Button>
      {children}
    </>
  );
}

/**
 * The right column of the panel's top (label, figure, note) on the grid's subgrid; while the budget
 * is edited, the figure is its input. Enter saves, Esc cancels. Without the provider, just the figure.
 */
export function BudgetFigure({ monthShort, label, figure, note }: { monthShort: string; label: ReactNode; figure: ReactNode; note: ReactNode }) {
  const edit = useContext(BudgetEditContext);
  return (
    <div className="col-start-2 row-span-3 row-start-1 grid grid-rows-subgrid gap-y-1.5 text-right">
      <span className="mb-0.5 self-end text-xs text-muted-foreground">
        {edit?.editing ? `Orçamento em ${monthShort}${edit.value?.source === "month" ? " (só este mês)" : ""}` : label}
      </span>
      {edit?.editing ? (
        <BudgetInput edit={edit} />
      ) : (
        <span className="t-panel-figure whitespace-nowrap">{figure}</span>
      )}
      <span className="text-xs whitespace-nowrap text-soft">
        {!edit?.editing ? note : edit.error && <span className="text-destructive">{edit.error}</span>}
      </span>
    </div>
  );
}

/** The amount as plain text at the figure's size, no box: only the caret shows it is being edited. */
function BudgetInput({ edit: { suggestion, text, error, pending, setText, cancel, save } }: { edit: BudgetEdit }) {
  const placeholder = suggestion > 0 ? toReais(roundUp(suggestion)) : "0,00";
  return (
    <input
      inputMode="decimal"
      aria-label="Orçamento"
      aria-invalid={error !== null}
      autoFocus
      disabled={pending}
      value={text}
      placeholder={placeholder}
      // As wide as its text, so the column doesn't grow into the name.
      style={{ width: `${Math.max(text.length, placeholder.length) + 1}ch` }}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") save();
        if (e.key === "Escape") cancel();
      }}
      className={`t-panel-figure justify-self-end bg-transparent text-right tabular-nums outline-none placeholder:text-faint ${error ? "text-negative" : ""}`}
    />
  );
}
