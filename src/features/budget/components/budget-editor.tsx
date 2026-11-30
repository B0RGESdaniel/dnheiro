"use client";

import { Pencil } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { parseMoney, toReais } from "@/lib/money";
import { removeBudgetLine, removeCap, saveCap, type ActionResult } from "../actions";
import type { BudgetValue } from "../budget";
import type { CapScope } from "../schema";

/** Rounds up to R$ 10, for suggested caps. */
const roundUp = (cents: number) => Math.ceil(cents / 1000) * 1000;

/** "1.234,56" without the currency, for the compact amounts beside the bars. */
const plain = (cents: number) => (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function useRun() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<ActionResult>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) onDone?.();
      else setError(result.message);
    });
  }
  return { pending, error, run };
}

/** What a category spent before, to fill the cap in one click. */
type Hints = { average: number; lastMonth: number };

type CapTarget = {
  /** The month on screen. */
  month: string;
  /** "novembro". */
  monthName: string;
};

/** The cap's value as a button ("800,00 ✎"), or "+ teto" without one; both open the cap editor. */
export function CapEditor({
  month,
  monthName,
  categoryId,
  name,
  value,
  hints,
}: CapTarget & { categoryId: string; name: string; value: BudgetValue | null; hints: Hints }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {value ? (
          <button
            type="button"
            aria-label={`Teto de ${name}: ${plain(value.amount)}. Editar`}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 tabular-nums hover:border-primary"
          >
            {plain(value.amount)}
            <Pencil aria-hidden className="size-3 text-faint" />
          </button>
        ) : (
          <button
            type="button"
            className="rounded-md border border-dashed border-input px-1.5 text-xs text-primary hover:border-primary"
            aria-label={`Criar teto para ${name}`}
          >
            + teto
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-xl">
        {open && (
          <CapForm
            month={month}
            monthName={monthName}
            title={`Teto de ${name}`}
            categories={null}
            initial={{ categoryId, value, hints }}
            onDone={() => setOpen(false)}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

/** "+ Teto para outra categoria": the editor with a category to pick first. */
export function NewCapEditor({ month, monthName, categories }: CapTarget & { categories: ({ id: string; name: string } & Hints)[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="rounded-md border border-dashed border-input px-2.5 py-1 text-[13px] text-primary hover:border-primary">
          + Teto para outra categoria
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 rounded-xl">
        {open && <CapForm month={month} monthName={monthName} title="Novo teto" categories={categories} initial={null} onDone={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}

function CapForm({
  month,
  monthName,
  title,
  categories,
  initial,
  onDone,
}: CapTarget & {
  title: string;
  /** To pick from (a new cap), or null when the category is given. */
  categories: ({ id: string; name: string } & Hints)[] | null;
  initial: { categoryId: string; value: BudgetValue | null; hints: Hints } | null;
  onDone: () => void;
}) {
  const { pending, error, run } = useRun();
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const hints = initial?.hints ?? categories?.find((c) => c.id === categoryId) ?? null;
  const suggested = (h: Hints | null) => (h ? roundUp(h.average || h.lastMonth) : 0);
  const [text, setText] = useState(() => {
    const cents = initial?.value?.amount ?? suggested(hints);
    return cents > 0 ? toReais(cents) : "";
  });
  const [scope, setScope] = useState<CapScope>(initial?.value?.source === "month" ? "month" : "default");
  const [invalid, setInvalid] = useState(false);
  const exists = initial?.value != null;

  function pick(id: string) {
    setCategoryId(id);
    const cents = suggested(categories?.find((c) => c.id === id) ?? null);
    setText(cents > 0 ? toReais(cents) : "");
  }

  function submit() {
    let cents: number;
    try {
      cents = Math.abs(parseMoney(text || "0", ","));
    } catch {
      return setInvalid(true);
    }
    if (!categoryId) return;
    setInvalid(false);
    run(() => saveCap({ month, categoryId, scope }, cents), onDone);
  }

  return (
    <form
      className="space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p className="font-medium">{title}</p>
      {categories && (
        <select value={categoryId} onChange={(e) => pick(e.target.value)} className="input w-full" aria-label="Categoria">
          <option value="">Escolha a categoria…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      <label
        className={`flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-base focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30 ${invalid ? "border-destructive" : "border-input"}`}
      >
        <span className="text-muted-foreground">R$</span>
        <input
          inputMode="decimal"
          aria-label="Valor do teto"
          aria-invalid={invalid}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full bg-transparent text-right tabular-nums outline-none"
        />
      </label>
      {hints && (hints.average > 0 || hints.lastMonth > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {hints.average > 0 && <Hint onClick={() => setText(toReais(hints.average))}>média 3 meses · {plain(hints.average)}</Hint>}
          {hints.lastMonth > 0 && <Hint onClick={() => setText(toReais(hints.lastMonth))}>mês passado · {plain(hints.lastMonth)}</Hint>}
        </div>
      )}
      <div role="radiogroup" aria-label="Vale para" className="flex rounded-lg border border-border p-0.5 text-[13px]">
        {(["default", "month"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={scope === s}
            onClick={() => setScope(s)}
            className="flex-1 rounded-md px-2 py-1 text-muted-foreground aria-checked:bg-brand-soft aria-checked:font-medium aria-checked:text-primary"
          >
            {s === "default" ? "Todo mês" : `Só em ${monthName}`}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {scope === "default" ? `Muda o padrão, a partir de ${monthName}.` : `Vale só para ${monthName}; os outros meses seguem o padrão.`}
      </p>
      {(error || invalid) && <p className="text-xs text-destructive">{invalid ? "Valor inválido" : error}</p>}
      <div className="flex items-center justify-between gap-2 pt-1">
        {exists ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="px-1 text-destructive"
            disabled={pending}
            onClick={() => run(() => removeCap({ month, categoryId }), onDone)}
          >
            Remover teto
          </Button>
        ) : (
          <span />
        )}
        <span className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onDone}>
            Cancelar
          </Button>
          <Button type="submit" size="sm" disabled={pending || !categoryId}>
            {exists ? "Salvar" : "Criar teto"}
          </Button>
        </span>
      </div>
    </form>
  );
}

function Hint({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-border bg-sunken px-2 py-0.5 text-xs text-soft tabular-nums hover:border-primary hover:text-primary"
    >
      {children}
    </button>
  );
}

/** "só em nov · padrão 200,00 · voltar" beside a cap the month adjusts. */
export function MonthBadge({
  month,
  monthShort,
  categoryId,
  defaultAmount,
}: {
  month: string;
  /** "nov". */
  monthShort: string;
  categoryId: string;
  /** The default it replaces; null when the month has a cap of its own without a default. */
  defaultAmount: number | null;
}) {
  const { pending, run } = useRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 rounded-full bg-info-soft px-2 text-[11px] text-info">
      só em {monthShort}
      {defaultAmount !== null && (
        <>
          <span>· padrão {plain(defaultAmount)} ·</span>
          <button type="button" disabled={pending} className="underline" onClick={() => run(() => removeBudgetLine({ month, categoryId }))}>
            voltar
          </button>
        </>
      )}
    </span>
  );
}
