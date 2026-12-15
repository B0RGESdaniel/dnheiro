"use client";

import { Scale } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ColorDot } from "@/components/color-dot";
import { FormFooter } from "@/components/form-footer";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Money } from "@/features/privacy/components/money";
import { formatYearMonth, type YearMonth } from "@/lib/dates";
import { parseMoney, toReais } from "@/lib/money";
import { rebalanceBudgets, restoreBudgets, type BudgetSnapshot } from "../actions";
import type { RebalanceLine } from "../rebalance";
import type { CapScope } from "../schema";

/** How long the rebalance can be undone from its toast. */
const UNDO_WINDOW_MS = 8000;

/** Cents typed in a line, or null when it doesn't parse. */
function centsOf(text: string): number | null {
  if (!text.trim()) return 0;
  try {
    return Math.abs(parseMoney(text, ","));
  } catch {
    return null;
  }
}

/**
 * The top bar's "Rebalancear": covers the month's overspending with what other categories have left
 * (`suggestRebalance`), each new budget editable, the total before → after below. Off when nothing is over.
 */
export function RebalanceButton({ month, lines, fromNow }: { month: YearMonth; lines: RebalanceLine[]; fromNow: boolean }) {
  const [open, setOpen] = useState(false);
  const empty = lines.length === 0;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={empty} title={empty ? "Nenhuma categoria passou do orçamento" : undefined} className="max-sm:size-8 max-sm:px-0">
          <Scale aria-hidden />
          <span className="max-sm:sr-only">Rebalancear</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="flex flex-col overflow-hidden max-sm:overflow-y-hidden sm:max-h-[85dvh] sm:max-w-xl">
        {open && <RebalanceForm month={month} lines={lines} fromNow={fromNow} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function RebalanceForm({ month, lines, fromNow, onDone }: { month: YearMonth; lines: RebalanceLine[]; fromNow: boolean; onDone: () => void }) {
  const [scope, setScope] = useState<CapScope>("month");
  const [texts, setTexts] = useState(() => lines.map((l) => toReais(l.suggested)));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const values = texts.map(centsOf);
  const before = lines.reduce((s, l) => s + l.budget, 0);
  const after = values.reduce<number>((s, v, i) => s + (v ?? lines[i]!.budget), 0);
  const diff = after - before;
  const over = lines.reduce((s, l) => s + Math.max(0, l.spent - l.budget), 0);
  const monthName = formatYearMonth(month).split(" ")[0]!.toLowerCase();

  function save() {
    if (values.some((v) => v === null)) return setError("Valor inválido");
    const changed = lines.flatMap((l, i) => (values[i] !== l.budget ? [{ categoryId: l.categoryId, amount: values[i]! }] : []));
    if (changed.length === 0) return onDone();
    setError(null);
    startTransition(async () => {
      const result = await rebalanceBudgets({ month, scope, lines: changed });
      if (!result.ok) return setError(result.message);
      onDone();
      toast("Orçamentos rebalanceados", {
        duration: UNDO_WINDOW_MS,
        action: { label: "Desfazer", onClick: () => void undo(result.undo) },
      });
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Rebalancear orçamentos</DialogTitle>
        <DialogDescription>
          Cobre <Money cents={over} format="reais" /> de estouro em {monthName} com a sobra de outras categorias. O total orçado não muda.
        </DialogDescription>
      </DialogHeader>
      {fromNow && (
        <div className="space-y-2">
          <Tabs value={scope} onValueChange={(v) => setScope(v as CapScope)}>
            <TabsList className="w-full">
              <TabsTrigger value="month" className="flex-1 justify-center">Só este mês</TabsTrigger>
              <TabsTrigger value="default" className="flex-1 justify-center">Daqui em diante</TabsTrigger>
            </TabsList>
          </Tabs>
          <p className="text-xs text-muted-foreground">
            {scope === "month" ? `Grava ajustes só para ${monthName}; os outros meses seguem o orçamento padrão.` : "Troca o orçamento padrão. Meses com ajuste próprio ficam como estão."}
          </p>
        </div>
      )}
      <div className="flat flex min-h-0 flex-col gap-3">
        <div className="hidden shrink-0 grid-cols-[minmax(0,1fr)_5.5rem_5rem_7rem] gap-3 text-xs text-muted-foreground sm:grid">
          <span>Categoria</span>
          <span className="text-right">Gasto</span>
          <span className="text-right">Orçado</span>
          <span className="text-right">Novo</span>
        </div>
        {/* Many categories: only the rows scroll; the scope, total and buttons stay in view. */}
        <div className="-mx-1 min-h-0 space-y-3 overflow-y-auto overscroll-contain px-1 py-0.5">
        {lines.map((l, i) => (
          <div key={l.categoryId} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 text-sm sm:grid-cols-[minmax(0,1fr)_5.5rem_5rem_7rem]">
            <div className="min-w-0">
              <span className="flex items-center gap-2">
                <ColorDot color={l.color} />
                <span className="truncate">{l.name}</span>
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums sm:hidden">
                gasto{" "}
                <span className={l.spent > l.budget ? "text-negative" : undefined}>
                  <Money cents={l.spent} format="reais" />
                </span>{" "}
                · orçado <Money cents={l.budget} format="reais" />
              </span>
            </div>
            <span className={`hidden text-right tabular-nums sm:block ${l.spent > l.budget ? "text-negative" : "text-secondary-foreground"}`}>
              <Money cents={l.spent} format="reais" />
            </span>
            <span className="hidden text-right text-muted-foreground tabular-nums sm:block">
              <Money cents={l.budget} format="reais" />
            </span>
            <input
              inputMode="decimal"
              aria-label={`Novo orçamento de ${l.name}`}
              aria-invalid={values[i] === null}
              value={texts[i]}
              disabled={pending}
              onChange={(e) => setTexts((t) => t.map((x, j) => (j === i ? e.target.value : x)))}
              onFocus={(e) => e.target.select()}
              className="input text-right tabular-nums max-sm:h-11 max-sm:text-base"
            />
          </div>
        ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-border pt-3 text-sm tabular-nums">
        <span className="flex-1 text-muted-foreground">Total orçado</span>
        <span className="text-muted-foreground">
          <Money cents={before} format="reais" /> →
        </span>
        <span className="font-medium">
          <Money cents={after} format="reais" />
        </span>
        {diff !== 0 && (
          <span className="text-warning">
            {diff > 0 ? "+" : "−"}
            <Money cents={Math.abs(diff)} format="reais" />
          </span>
        )}
      </div>
      {error && <p className="text-sm text-negative">{error}</p>}
      <FormFooter>
        <Button disabled={pending} onClick={save}>
          Salvar
        </Button>
      </FormFooter>
    </>
  );
}

async function undo(snapshot: BudgetSnapshot) {
  const result = await restoreBudgets(snapshot);
  if (!result.ok) return void toast.error(result.message, { duration: UNDO_WINDOW_MS });
  toast("Alteração desfeita", { duration: 3000 });
}
