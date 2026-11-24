"use client";

import { useCallback, useOptimistic, useState, useTransition } from "react";
import { ApplyRulesButton } from "@/features/rules/components/apply-rules-button";
import { RuleForm } from "@/features/rules/components/rule-form";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { setTransactionCategory, setTransactionTransfer, type RuleSuggestion } from "../actions";
import type { TransactionListItem } from "../queries";

type CategoryOption = { id: string; name: string };

type Panel = { stage: "suggest"; suggestion: RuleSuggestion } | { stage: "apply" } | null;

type Props = {
  tx: TransactionListItem;
  categories: CategoryOption[];
  selected: boolean;
  /** `shift`: extend the selection from the last clicked row. */
  onSelect: (shift: boolean) => void;
};

export function TransactionRow({ tx, categories, selected, onSelect }: Props) {
  const [pending, startTransition] = useTransition();
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);
  // Show the new value right away; the server refresh replaces it with the real one.
  const [categoryId, setOptimisticCategory] = useOptimistic(tx.categoryId);
  const [isTransfer, setOptimisticTransfer] = useOptimistic(tx.isTransfer);
  const showApply = useCallback(() => setPanel({ stage: "apply" }), []);

  function changeCategory(nextCategoryId: string) {
    setError(null);
    startTransition(async () => {
      setOptimisticCategory(nextCategoryId || null);
      const result = await setTransactionCategory(tx.id, nextCategoryId || null);
      if (!result.ok) return setError(result.message);
      setPanel(result.suggestion ? { stage: "suggest", suggestion: result.suggestion } : null);
    });
  }

  function toggleTransfer() {
    startTransition(async () => {
      setOptimisticTransfer(!isTransfer);
      await setTransactionTransfer(tx.id, !isTransfer);
    });
  }

  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? "";

  return (
    <>
      <tr className={`${pending ? "opacity-60" : ""} ${selected ? "bg-zinc-50" : ""}`}>
        <td className="py-1.5 pr-2">
          <input
            type="checkbox"
            aria-label={`Selecionar ${tx.description}`}
            checked={selected}
            // Checkbox changes come from a click (also for the keyboard), which carries shiftKey.
            onChange={(e) => onSelect((e.nativeEvent as MouseEvent).shiftKey)}
          />
        </td>
        <td className="py-1.5 pr-3 whitespace-nowrap">{formatIsoDate(tx.date)}</td>
        <td className="py-1.5 pr-3">
          {tx.description}
          {tx.installment && <span className="ml-2 text-xs text-zinc-500">{tx.installment}</span>}
          {tx.isPending && (
            <span
              className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800"
              title="Ainda não confirmada pelo banco: pode mudar até a fatura fechar"
            >
              pendente
            </span>
          )}
          {isTransfer && (
            <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
              {tx.paysBill ? "pagamento de fatura" : "transferência"}
            </span>
          )}
          {error && <span className="ml-2 text-xs text-red-600">{error}</span>}
        </td>
        <td className="py-1.5 pr-3 whitespace-nowrap text-zinc-500">{tx.accountName}</td>
        <td className="py-1.5 pr-3">
          <select
            aria-label="Categoria"
            value={categoryId ?? ""}
            onChange={(e) => changeCategory(e.target.value)}
            disabled={pending}
            className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 hover:border-zinc-300"
          >
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </td>
        <td
          className={`py-1.5 pr-3 text-right whitespace-nowrap tabular-nums ${
            isTransfer ? "text-zinc-400" : tx.amount > 0 ? "text-green-700" : ""
          }`}
        >
          {formatBRL(tx.amount)}
        </td>
        <td className="py-1.5 text-right">
          <button
            type="button"
            onClick={toggleTransfer}
            disabled={pending || tx.paysBill}
            title={
              tx.paysBill
                ? "Vinculado a uma fatura: desvincule na página de faturas do cartão"
                : isTransfer
                  ? "Desmarcar transferência"
                  : "Marcar como transferência (não conta nos totais)"
            }
            className="rounded px-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            ⇄
          </button>
        </td>
      </tr>

      {panel && (
        <tr>
          <td colSpan={7} className="bg-zinc-50 px-3 py-3">
            {panel.stage === "suggest" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <p>
                    Criar regra para <strong>{categoryName(panel.suggestion.categoryId)}</strong>? Ajuste o padrão se
                    quiser.
                  </p>
                  <button type="button" onClick={() => setPanel(null)} className="btn-secondary">
                    Agora não
                  </button>
                </div>
                <RuleForm
                  categories={categories}
                  defaults={panel.suggestion}
                  onDone={showApply}
                />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span>Regra criada.</span>
                <ApplyRulesButton />
                <button type="button" onClick={() => setPanel(null)} className="btn-secondary">
                  Fechar
                </button>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
