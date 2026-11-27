"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { AccountName } from "@/features/accounts/components/account-name";
import { ApplyRulesButton } from "@/features/rules/components/apply-rules-button";
import { RuleForm } from "@/features/rules/components/rule-form";
import { setTransactionCategory, setTransactionTransfer, type RuleSuggestion } from "@/features/transactions/actions";
import { CategoryDot } from "@/features/transactions/components/transaction-columns";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { confirmTransactions } from "../actions";
import type { AutoClassified, AutoReason, NewTransaction } from "../new-transactions";

type CategoryOption = { id: string; name: string; color: string };

const REASON_LABELS: Record<AutoReason, string> = {
  "bill-payment": "pagamento de fatura",
  transfer: "transferência entre contas",
  recurring: "recorrente",
  rule: "regra",
};

/** After a manual category, offer the rule (the row itself leaves the list on refresh). */
type Panel = { stage: "suggest"; suggestion: RuleSuggestion; description: string } | { stage: "apply" } | null;

/**
 * The Inbox's new transactions: the ones without a category, classified one by one (which takes
 * each out of the list), and the ones classified on arrival, confirmed together or fixed first.
 */
export function NewTransactions({
  uncategorized,
  automatic,
  categories,
}: {
  uncategorized: NewTransaction[];
  automatic: AutoClassified[];
  categories: CategoryOption[];
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? "";

  return (
    <>
      {panel && (
        <div className="space-y-2 rounded-lg border border-border bg-sunken p-3 text-sm">
          {panel.stage === "suggest" ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <p>
                  <span className="text-muted-foreground">{panel.description}</span> foi para{" "}
                  <strong>{categoryName(panel.suggestion.categoryId)}</strong>. Criar uma regra para as próximas?
                </p>
                <button type="button" onClick={() => setPanel(null)} className="btn-secondary">
                  Agora não
                </button>
              </div>
              <RuleForm categories={categories} defaults={panel.suggestion} onDone={() => setPanel({ stage: "apply" })} inline />
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span>Regra criada. Aplicar às que ainda estão sem categoria?</span>
              <ApplyRulesButton />
              <button type="button" onClick={() => setPanel(null)} className="btn-secondary">
                Fechar
              </button>
            </div>
          )}
        </div>
      )}

      {uncategorized.length > 0 && (
        <section className="space-y-3">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">
              Sem categoria <span className="text-sm font-normal text-muted-foreground">({uncategorized.length})</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Escolha a categoria, marque como transferência ou confirme assim mesmo; cada uma sai da lista ao decidir.
            </p>
          </div>
          <ul className="divide-y divide-divider rounded-lg border border-border px-3">
            {uncategorized.map((tx) => (
              <NewRow
                key={tx.id}
                tx={tx}
                categories={categories}
                onSuggestion={(suggestion) => setPanel({ stage: "suggest", suggestion, description: tx.description })}
              />
            ))}
          </ul>
        </section>
      )}

      {automatic.length > 0 && <AutomaticSection items={automatic} categories={categories} />}
    </>
  );
}

function AutomaticSection({ items, categories }: { items: AutoClassified[]; categories: CategoryOption[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function confirmAll() {
    setError(null);
    startTransition(async () => {
      const result = await confirmTransactions(items.map((t) => t.id));
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <section className={`space-y-3 ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 space-y-1">
          <h2 className="text-lg font-semibold">
            Classificadas automaticamente <span className="text-sm font-normal text-muted-foreground">({items.length})</span>
          </h2>
          <p className="text-sm text-muted-foreground">Confira e corrija o que estiver errado; o resto confirme de uma vez.</p>
        </div>
        <Button onClick={confirmAll} disabled={pending}>
          {pending ? "Confirmando…" : `Confirmar todas (${items.length})`}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <ul className="divide-y divide-divider rounded-lg border border-border px-3">
        {items.map((tx) => (
          <NewRow key={tx.id} tx={tx} categories={categories} reason={tx.reason} />
        ))}
      </ul>
    </section>
  );
}

function NewRow({
  tx,
  categories,
  reason,
  onSuggestion,
}: {
  tx: NewTransaction;
  categories: CategoryOption[];
  /** Set in the automatic block: what classified it. */
  reason?: AutoReason;
  onSuggestion?: (suggestion: RuleSuggestion) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The row leaves the list once the server refresh lands; until then it shows the choice.
  const [categoryId, setOptimisticCategory] = useOptimistic(tx.categoryId);
  const color = categories.find((c) => c.id === categoryId)?.color ?? null;

  function run(action: () => Promise<void>) {
    setError(null);
    startTransition(action);
  }

  function changeCategory(next: string) {
    run(async () => {
      setOptimisticCategory(next || null);
      const result = await setTransactionCategory(tx.id, next || null);
      if (!result.ok) return setError(result.message);
      if (result.suggestion) onSuggestion?.(result.suggestion);
    });
  }

  function markTransfer(isTransfer: boolean) {
    run(async () => {
      const result = await setTransactionTransfer(tx.id, isTransfer);
      if (!result.ok) setError("Não foi possível alterar");
    });
  }

  function confirm() {
    run(async () => {
      const result = await confirmTransactions([tx.id]);
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <li className={`flex flex-wrap items-center gap-3 py-2 text-sm ${pending ? "opacity-60" : ""}`}>
      <span className="w-20 text-muted-foreground tabular-nums">{formatIsoDate(tx.date)}</span>
      <span className="min-w-0 flex-1 truncate" title={tx.description}>
        {tx.description}
        <AccountName name={tx.accountName} color={tx.accountColor} className="ml-2 align-middle text-xs text-muted-foreground" />
        {reason && (
          <span className="ml-2 text-xs text-muted-foreground">
            · {REASON_LABELS[reason]}
            {reason === "recurring" && tx.recurringName && `: ${tx.recurringName}`}
          </span>
        )}
      </span>
      <span className={`w-24 text-right tabular-nums ${tx.isTransfer ? "text-faint" : tx.amount > 0 ? "text-positive" : ""}`}>
        {formatBRL(tx.amount)}
      </span>
      {tx.isTransfer ? (
        <span className="flex w-56 items-center justify-between gap-2 text-muted-foreground">
          Transferência
          {!tx.paysBill && (
            <button type="button" className="text-xs hover:text-foreground" disabled={pending} onClick={() => markTransfer(false)}>
              não é
            </button>
          )}
        </span>
      ) : (
        <span className="flex w-56 items-center gap-1.5">
          <CategoryDot color={color} />
          <select
            aria-label="Categoria"
            value={categoryId ?? ""}
            onChange={(e) => changeCategory(e.target.value)}
            disabled={pending}
            className="input min-w-0 flex-1 py-1"
          >
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </span>
      )}
      <span className="flex gap-1">
        {!tx.isTransfer && !reason && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => markTransfer(true)} title="Transferência entre contas suas">
            Transferência
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={confirm}
          title={reason ? "Está certa: sai do Inbox" : "Deixar sem categoria: sai do Inbox"}
        >
          ✓
        </Button>
      </span>
      {error && <p className="w-full text-xs text-destructive">{error}</p>}
    </li>
  );
}
