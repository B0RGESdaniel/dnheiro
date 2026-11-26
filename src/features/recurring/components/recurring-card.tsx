"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { deleteRecurring, setRecurringEnded, unlinkOccurrence, updateRecurring } from "../actions";
import type { RecurringListItem } from "../queries";
import type { PeriodStatus } from "../schedule";
import { KIND_LABELS } from "../schema";
import { RecurringForm } from "./recurring-form";

type Option = { id: string; name: string };

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function StatusBadge({ status, income }: { status: PeriodStatus; income: boolean }) {
  const base = "rounded px-1.5 py-0.5 text-xs whitespace-nowrap";
  switch (status.kind) {
    case "paid":
      return <span className={`${base} bg-green-50 text-green-800`}>✓ {income ? "recebido" : "pago"} em {formatIsoDate(status.date).slice(0, 5)}</span>;
    case "upcoming":
      return <span className={`${base} bg-zinc-100 text-zinc-600`}>◷ previsto {formatIsoDate(status.expected).slice(0, 5)}</span>;
    case "due":
      return <span className={`${base} bg-amber-50 text-amber-800`}>◷ esperado {formatIsoDate(status.expected).slice(0, 5)}</span>;
    case "late":
      return <span className={`${base} bg-red-50 text-red-700`}>⚠ não apareceu ({formatIsoDate(status.expected).slice(0, 5)})</span>;
    case "ended":
      return <span className={`${base} bg-zinc-100 text-zinc-500`}>encerrada</span>;
  }
}

export function RecurringCard({
  item,
  status,
  accounts,
  categories,
}: {
  item: RecurringListItem;
  status: PeriodStatus;
  accounts: Option[];
  categories: Option[];
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const schedule =
    item.cadence === "monthly" ? `todo dia ${item.day}` : `todo ano em ${item.day} ${MONTHS[(item.month ?? 1) - 1]}`;
  const chargeAmount = new Map(item.charges.map((c) => [c.id, c.expectedAmount]));

  function run(action: () => Promise<{ ok: boolean; message?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.message ?? "Erro");
    });
  }

  return (
    <li className={`py-3 ${pending ? "opacity-60" : ""} ${item.endedAt ? "text-zinc-500" : ""}`}>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3">
          <span
            aria-hidden
            className={`size-2.5 shrink-0 rounded-full ${item.categoryColor ? "" : "border border-zinc-400"}`}
            style={item.categoryColor ? { backgroundColor: item.categoryColor } : undefined}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{item.name}</span>
            <span className="block text-xs text-zinc-500">
              {item.direction === "out" && item.kind !== "other" && `${KIND_LABELS[item.kind]} · `}
              {schedule}
              {item.charges.length > 1 && ` · ${item.charges.length} cobranças`}
              {item.categoryName && ` · ${item.categoryName}`}
              {item.accountName && ` · ${item.accountName}`}
            </span>
          </span>
          <StatusBadge status={status} income={item.direction === "in"} />
          <span className={`w-28 text-right tabular-nums ${item.direction === "in" ? "text-green-700" : ""}`}>
            {formatBRL(item.direction === "in" ? item.expectedAmount : -item.expectedAmount)}
          </span>
          <span className="text-zinc-400 transition-transform group-open:rotate-90">›</span>
        </summary>

        <div className="mt-3 space-y-3 pl-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span className="space-y-0.5">
              {item.charges.map((c) => (
                <span key={c.id} className="block">
                  <code className="rounded bg-zinc-100 px-1">{c.pattern}</code>
                  {c.matchType === "regex" && " (regex)"} · {formatBRL(c.expectedAmount)}
                  {c.tolerancePct > 0 && ` ±${c.tolerancePct}%`}
                </span>
              ))}
              <span className="block">
                margem ±{item.windowDays} dias · desde {formatIsoDate(item.startDate)}
              </span>
            </span>
            <span className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={pending}>
                Editar
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => run(() => setRecurringEnded(item.id, !item.endedAt))}
                disabled={pending}
                title={item.endedAt ? undefined : "Assinatura cancelada: deixa de ser esperada a partir de hoje"}
              >
                {item.endedAt ? "Reativar" : "Encerrar"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-red-700"
                disabled={pending}
                onClick={() => {
                  if (window.confirm(`Excluir "${item.name}"? As transações continuam, só deixam de ser ocorrências.`)) {
                    run(() => deleteRecurring(item.id));
                  }
                }}
              >
                Excluir
              </Button>
            </span>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}

          {item.occurrences.length === 0 ? (
            <p className="text-sm text-zinc-500">Nenhuma ocorrência reconhecida ainda.</p>
          ) : (
            <ul className="divide-y divide-zinc-100 text-sm">
              {item.occurrences.map((o) => {
                const expected = o.chargeId ? chargeAmount.get(o.chargeId) : undefined;
                const differs = expected !== undefined && Math.abs(o.amount) !== expected;
                return (
                  <li key={o.id} className="flex items-center gap-3 py-1">
                    <span className="w-20 text-zinc-500 tabular-nums">{formatIsoDate(o.date)}</span>
                    <span className="min-w-0 flex-1 truncate">{o.description}</span>
                    <span
                      className={`w-24 text-right tabular-nums ${differs ? "text-amber-700" : ""}`}
                      title={differs ? `Diferente do valor esperado (${formatBRL(expected)})` : undefined}
                    >
                      {formatBRL(o.amount)}
                    </span>
                    <button
                      type="button"
                      className="text-xs text-zinc-400 hover:text-zinc-700"
                      disabled={pending}
                      onClick={() => run(() => unlinkOccurrence(o.id))}
                      title="Não é deste recorrente (não será reconhecida de novo)"
                    >
                      desvincular
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </details>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Editar recorrente</DialogTitle>
          </DialogHeader>
          {editing && (
            <RecurringForm
              defaults={{
                name: item.name,
                kind: item.kind,
                accountId: item.accountId,
                direction: item.direction,
                charges: item.charges.map(({ id, matchType, pattern, expectedAmount, tolerancePct }) => ({
                  id,
                  matchType,
                  pattern,
                  expectedAmount,
                  tolerancePct,
                })),
                cadence: item.cadence,
                day: item.day,
                month: item.month,
                windowDays: item.windowDays,
                categoryId: item.categoryId,
                startDate: item.startDate,
              }}
              accounts={accounts}
              categories={categories}
              submitLabel="Salvar"
              note="As ocorrências já reconhecidas continuam vinculadas."
              onSubmit={(input) => updateRecurring(item.id, input)}
              onDone={() => setEditing(false)}
              onCancel={() => setEditing(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </li>
  );
}
