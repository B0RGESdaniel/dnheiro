"use client";

import { Pencil } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { parseMoney, toReais } from "@/lib/money";
import { removeBudgetLine, removeCap, resetMonthTarget, saveCap, saveTarget, type ActionResult } from "../actions";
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

type MonthOnScreen = {
  /** The month on screen. */
  month: string;
  /** "novembro". */
  monthName: string;
};

/** A one-click amount beside the input. */
type Shortcut = { label: string; cents: number };

/**
 * An amount in R$ with shortcuts and where it applies (every month or only this one), saved
 * through `onSave`. Shared by the caps and the spending target.
 */
function AmountForm({
  monthName,
  title,
  top,
  shortcuts,
  initial,
  scope: initialScope,
  submitLabel,
  canSubmit = true,
  onSave,
  onRemove,
  onDone,
}: {
  monthName: string;
  title: string;
  /** Above the amount (the category to pick, for a new cap). */
  top?: ReactNode;
  shortcuts: Shortcut[];
  initial: number;
  scope: CapScope;
  submitLabel: string;
  canSubmit?: boolean;
  onSave: (cents: number, scope: CapScope) => Promise<ActionResult>;
  onRemove?: { label: string; action: () => Promise<ActionResult> };
  onDone: () => void;
}) {
  const { pending, error, run } = useRun();
  const [text, setText] = useState(initial > 0 ? toReais(initial) : "");
  const [scope, setScope] = useState<CapScope>(initialScope);
  const [invalid, setInvalid] = useState(false);

  function submit() {
    let cents: number;
    try {
      cents = Math.abs(parseMoney(text || "0", ","));
    } catch {
      return setInvalid(true);
    }
    setInvalid(false);
    run(() => onSave(cents, scope), onDone);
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
      {top}
      <label
        className={`flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-base focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30 ${invalid ? "border-destructive" : "border-input"}`}
      >
        <span className="text-muted-foreground">R$</span>
        <input
          inputMode="decimal"
          aria-label="Valor"
          aria-invalid={invalid}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full bg-transparent text-right tabular-nums outline-none"
        />
      </label>
      {shortcuts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {shortcuts.map((s) => (
            <Hint key={s.label} onClick={() => setText(toReais(s.cents))}>
              {s.label} · {plain(s.cents)}
            </Hint>
          ))}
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
        {onRemove ? (
          <Button type="button" variant="ghost" size="sm" className="px-1 text-destructive" disabled={pending} onClick={() => run(onRemove.action, onDone)}>
            {onRemove.label}
          </Button>
        ) : (
          <span />
        )}
        <span className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onDone}>
            Cancelar
          </Button>
          <Button type="submit" size="sm" disabled={pending || !canSubmit}>
            {submitLabel}
          </Button>
        </span>
      </div>
    </form>
  );
}

const capShortcuts = (h: Hints | null): Shortcut[] =>
  h
    ? [
        ...(h.average > 0 ? [{ label: "média 3 meses", cents: h.average }] : []),
        ...(h.lastMonth > 0 ? [{ label: "mês passado", cents: h.lastMonth }] : []),
      ]
    : [];

/** The cap's value as a button ("800,00 ✎"), or "+ teto" without one; both open the cap editor. */
export function CapEditor({
  month,
  monthName,
  categoryId,
  name,
  value,
  hints,
}: MonthOnScreen & { categoryId: string; name: string; value: BudgetValue | null; hints: Hints }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {value ? (
          <button
            type="button"
            aria-label={`Teto de ${name}: ${plain(value.amount)}. Editar`}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 tabular-nums hover:border-primary max-sm:px-2 max-sm:py-1.5"
          >
            {plain(value.amount)}
            <Pencil aria-hidden className="size-3 text-faint" />
          </button>
        ) : (
          <button
            type="button"
            className="rounded-md border border-dashed border-input px-1.5 text-xs text-primary hover:border-primary max-sm:px-2 max-sm:py-2"
            aria-label={`Criar teto para ${name}`}
          >
            + teto
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-xl">
        {open && (
          <AmountForm
            monthName={monthName}
            title={`Teto de ${name}`}
            shortcuts={capShortcuts(hints)}
            initial={value?.amount ?? roundUp(hints.average || hints.lastMonth)}
            scope={value?.source === "month" ? "month" : "default"}
            submitLabel={value ? "Salvar" : "Criar teto"}
            onSave={(cents, scope) => saveCap({ month, categoryId, scope }, cents)}
            onRemove={value ? { label: "Remover teto", action: () => removeCap({ month, categoryId }) } : undefined}
            onDone={() => setOpen(false)}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

/** "+ Teto para outra categoria": the editor with a category to pick first. */
export function NewCapEditor({ month, monthName, categories }: MonthOnScreen & { categories: ({ id: string; name: string } & Hints)[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="rounded-md border border-dashed border-input px-2.5 py-1 text-[13px] text-primary hover:border-primary">
          + Teto para outra categoria
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 rounded-xl">
        {open && <NewCapForm month={month} monthName={monthName} categories={categories} onDone={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}

function NewCapForm({ month, monthName, categories, onDone }: MonthOnScreen & { categories: ({ id: string; name: string } & Hints)[]; onDone: () => void }) {
  const [categoryId, setCategoryId] = useState("");
  const chosen = categories.find((c) => c.id === categoryId) ?? null;
  return (
    <AmountForm
      // Remount on a new category so the amount starts from its average.
      key={categoryId}
      monthName={monthName}
      title="Novo teto"
      top={
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input w-full" aria-label="Categoria">
          <option value="">Escolha a categoria…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      }
      shortcuts={capShortcuts(chosen)}
      initial={chosen ? roundUp(chosen.average || chosen.lastMonth) : 0}
      scope="default"
      submitLabel="Criar teto"
      canSubmit={chosen !== null}
      onSave={(cents, scope) => saveCap({ month, categoryId, scope }, cents)}
      onDone={onDone}
    />
  );
}

/** The day-to-day spending target as a big button; it opens its editor with the average and cuts from it. */
export function TargetEditor({
  month,
  monthName,
  value,
  amount,
  average,
}: MonthOnScreen & {
  /** The target stored, or null while the average stands in. */
  value: BudgetValue | null;
  amount: number;
  average: number;
}) {
  const [open, setOpen] = useState(false);
  const tens = (cents: number) => Math.round(cents / 1000) * 1000;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Gasto alvo: ${plain(amount)}. Editar`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-0.5 text-[22px] font-medium tabular-nums hover:border-primary"
        >
          {plain(amount)}
          <Pencil aria-hidden className="size-3.5 text-faint" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 rounded-xl">
        {open && (
          <AmountForm
            monthName={monthName}
            title="Gasto alvo do dia a dia"
            shortcuts={
              average > 0
                ? [
                    { label: "média real", cents: tens(average) },
                    { label: "−10%", cents: tens(average * 0.9) },
                    { label: "−20%", cents: tens(average * 0.8) },
                  ]
                : []
            }
            initial={amount}
            scope={value?.source === "month" ? "month" : "default"}
            submitLabel="Salvar"
            onSave={(cents, scope) => saveTarget({ month, scope }, cents)}
            onDone={() => setOpen(false)}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

/** "só em dez · padrão 2.300,00 · voltar" beside a target the month adjusts. */
export function TargetMonthBadge({ month, monthShort, defaultAmount }: { month: string; monthShort: string; defaultAmount: number | null }) {
  const { pending, run } = useRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 rounded-full bg-info-soft px-2 text-[11px] text-info">
      só em {monthShort}
      {defaultAmount !== null && (
        <>
          <span>· padrão {plain(defaultAmount)} ·</span>
          <button type="button" disabled={pending} className="underline" onClick={() => run(() => resetMonthTarget(month))}>
            voltar
          </button>
        </>
      )}
    </span>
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
