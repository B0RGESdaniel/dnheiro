"use client";

import { useState, useTransition } from "react";
import { bulkUpdateTransactions, type BulkChange, type BulkTarget } from "../actions";
import type { TransactionListItem } from "../queries";
import { emptySelection, togglePage, toggleRow, type Selection } from "../selection";
import { TransactionRow } from "./transaction-row";

type CategoryOption = { id: string; name: string };

type Props = {
  rows: TransactionListItem[];
  categories: CategoryOption[];
  /** Matching transactions on every page. */
  total: number;
  /** Current filters as a query string, for "select all matching". */
  search: string;
};

/** Key it by filters and page: the selection never outlives the rows it was made on. */
export function TransactionTable({ rows, categories, total, search }: Props) {
  const [selection, setSelection] = useState<Selection>(emptySelection);
  const [allMatching, setAllMatching] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const visibleIds = rows.map((r) => r.id);
  const pageSelected = visibleIds.length > 0 && visibleIds.every((id) => selection.ids.has(id));
  const count = allMatching ? total : selection.ids.size;

  function clear() {
    setSelection(emptySelection);
    setAllMatching(false);
  }

  function apply(change: BulkChange) {
    const target: BulkTarget = allMatching ? { kind: "filters", search } : { kind: "ids", ids: [...selection.ids] };
    if (allMatching && !window.confirm(`Aplicar a todas as ${total} transações do filtro, em todas as páginas?`)) return;
    setMessage(null);
    startTransition(async () => {
      const result = await bulkUpdateTransactions(target, change);
      if (!result.ok) return setMessage({ text: result.message, error: true });
      clear();
      setMessage({ text: `${result.updated} ${result.updated === 1 ? "transação atualizada" : "transações atualizadas"}.`, error: false });
    });
  }

  return (
    <div className="space-y-2">
      {count > 0 ? (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm">
          <span className="font-medium">
            {count} {count === 1 ? "selecionada" : "selecionadas"}
          </span>
          <select
            aria-label="Categoria para as selecionadas"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={pending}
            className="input w-48 py-1"
          >
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => apply({ kind: "category", categoryId: categoryId || null })}
            disabled={pending}
            className="btn-primary py-1"
          >
            Definir categoria
          </button>
          <button
            type="button"
            onClick={() => apply({ kind: "transfer", isTransfer: true })}
            disabled={pending}
            className="btn-secondary py-1"
            title="Não contam nos totais. Pagamentos de fatura não são alterados."
          >
            Marcar transferência
          </button>
          <button
            type="button"
            onClick={() => apply({ kind: "transfer", isTransfer: false })}
            disabled={pending}
            className="btn-secondary py-1"
          >
            Desmarcar transferência
          </button>
          <button type="button" onClick={clear} disabled={pending} className="ml-auto text-zinc-500 hover:text-zinc-800">
            Limpar seleção
          </button>
        </div>
      ) : (
        <p className="text-xs text-zinc-500">Marque linhas para alterar várias de uma vez. Shift+clique seleciona um intervalo.</p>
      )}

      {pageSelected && total > rows.length && (
        <p className="rounded-md bg-zinc-50 px-3 py-2 text-sm">
          {allMatching ? (
            <>
              Todas as {total} transações do filtro estão selecionadas.{" "}
              <button type="button" onClick={clear} className="underline">
                Limpar seleção
              </button>
            </>
          ) : (
            <>
              As {rows.length} desta página estão selecionadas.{" "}
              <button type="button" onClick={() => setAllMatching(true)} className="underline">
                Selecionar todas as {total} do filtro
              </button>
            </>
          )}
        </p>
      )}

      {message && <p className={`text-sm ${message.error ? "text-red-600" : "text-green-700"}`}>{message.text}</p>}

      <div className={`overflow-x-auto ${pending ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 text-left text-zinc-500">
            <tr>
              <th className="w-8 py-2 pr-2">
                <input
                  type="checkbox"
                  aria-label="Selecionar a página"
                  checked={pageSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = !pageSelected && selection.ids.size > 0;
                  }}
                  onChange={() => {
                    setAllMatching(false);
                    setSelection((s) => togglePage(s, visibleIds));
                  }}
                />
              </th>
              <th className="py-2 pr-3 font-medium">Data</th>
              <th className="py-2 pr-3 font-medium">Descrição</th>
              <th className="py-2 pr-3 font-medium">Conta</th>
              <th className="w-48 py-2 pr-3 font-medium">Categoria</th>
              <th className="py-2 pr-3 text-right font-medium">Valor</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                categories={categories}
                selected={allMatching || selection.ids.has(tx.id)}
                onSelect={(shift) => {
                  setAllMatching(false);
                  setSelection((s) => toggleRow(allMatching ? { ids: new Set(visibleIds), anchor: null } : s, visibleIds, tx.id, shift));
                }}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
