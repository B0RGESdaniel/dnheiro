"use client";

import { Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { ColorPill } from "@/components/color-pill";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Money } from "@/features/privacy/components/money";
import { dayLabel, type CategoryOption } from "@/features/transactions/components/transaction-columns";
import { createRecurring, draftRecurring } from "../actions";
import type { RecentOutflow } from "../queries";
import type { RecurringInput } from "../schema";
import { draftToInput } from "../suggest";
import { RecurringForm } from "./recurring-form";

const DESCRIPTION = "As outras ocorrências do histórico são reconhecidas ao salvar.";

/** The top bar's "+": pick recent outflows (the charges of one service), then confirm the drafted recurring item. */
export function NewRecurring({
  outflows,
  accounts,
  categories,
}: {
  outflows: RecentOutflow[];
  accounts: { id: string; name: string }[];
  categories: CategoryOption[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [draft, setDraft] = useState<RecurringInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setQuery("");
      setSelected(new Set());
      setDraft(null);
      setError(null);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function proceed() {
    setError(null);
    const picked = outflows.filter((o) => selected.has(o.id));
    // The category to suggest: the selection's, when they share one.
    const categoryIds = new Set(picked.map((o) => o.categoryId));
    const categoryId = categoryIds.size === 1 ? [...categoryIds][0]! : null;
    startTransition(async () => {
      const result = await draftRecurring([...selected]);
      if (!result.ok) return setError(result.message);
      setDraft(draftToInput(result.draft, categoryId));
    });
  }

  const categoryOf = new Map(categories.map((c) => [c.id, c]));
  const needle = query.trim().toLowerCase();
  const visible = needle ? outflows.filter((o) => o.description.toLowerCase().includes(needle)) : outflows;
  const byDay = Map.groupBy(visible, (o) => o.date);

  return (
    <>
      <Button variant="outline" size="icon-sm" aria-label="Novo recorrente" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Novo recorrente</DialogTitle>
            <DialogDescription>
              {draft
                ? `Preenchido a partir ${selected.size === 1 ? "desta transação" : `das ${selected.size} transações selecionadas`}. ${DESCRIPTION}`
                : `Escolha a cobrança (ou as cobranças do mesmo serviço) dos últimos 15 dias. ${DESCRIPTION}`}
            </DialogDescription>
          </DialogHeader>

          {draft ? (
            <RecurringForm
              defaults={draft}
              accounts={accounts}
              categories={categories}
              submitLabel="Criar recorrente"
              onSubmit={(input) => createRecurring(input, [...selected])}
              onDone={() => onOpenChange(false)}
              onCancel={() => setDraft(null)}
            />
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar descrição" aria-label="Buscar descrição" className="input py-1.5 text-sm" />
              <div className="-mx-2 max-h-[min(24rem,55vh)] overflow-y-auto">
                {byDay.size === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    {needle ? "Nenhuma saída encontrada nos últimos 15 dias." : "Nenhuma saída sem recorrente nos últimos 15 dias."}
                  </p>
                ) : (
                  [...byDay].map(([date, rows]) => (
                    <section key={date} aria-label={dayLabel(date)}>
                      <h4 className="px-2 pt-3 pb-1 text-xs text-muted-foreground first-letter:uppercase">{dayLabel(date)}</h4>
                      <ul className="flex flex-col gap-0.5">
                        {rows.map((o) => {
                          const checked = selected.has(o.id);
                          const category = o.categoryId ? categoryOf.get(o.categoryId) : undefined;
                          return (
                            <li key={o.id}>
                              <label className={`flex cursor-pointer items-center gap-3 rounded-[10px] px-2 py-2 text-sm ${checked ? "bg-muted" : "hover:bg-muted"}`}>
                                <Checkbox checked={checked} onCheckedChange={() => toggle(o.id)} />
                                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                  <span className="truncate" title={o.description}>
                                    {o.description}
                                  </span>
                                  <span className="truncate text-xs text-muted-foreground">{o.accountName}</span>
                                </span>
                                <span className="flex min-w-0 shrink text-xs text-muted-foreground max-sm:hidden">
                                  <ColorPill color={category?.color}>{category?.name ?? "Sem categoria"}</ColorPill>
                                </span>
                                <span className="w-24 shrink-0 text-right font-medium tabular-nums">
                                  <Money cents={-o.amount} />
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))
                )}
              </div>
              <div className="flex items-center justify-between gap-3 border-t pt-4">
                <span className={`text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}>
                  {error ?? (selected.size === 0 ? "Nenhuma selecionada" : selected.size === 1 ? "1 selecionada" : `${selected.size} selecionadas`)}
                </span>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                    Cancelar
                  </Button>
                  <Button size="sm" disabled={selected.size === 0 || pending} onClick={proceed}>
                    Continuar
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
