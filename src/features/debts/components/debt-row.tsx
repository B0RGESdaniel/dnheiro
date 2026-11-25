"use client";

import { useCallback, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import {
  addManualPayment,
  deleteDebt,
  linkDebtPayment,
  listDebtCandidates,
  removeDebtPayment,
  setDebtClosed,
  type ActionResult,
  type DebtCandidate,
} from "../actions";
import { isOverdue } from "../debts";
import type { DebtListItem } from "../queries";
import { DebtForm } from "./debt-form";

type Panel = "edit" | "manual" | "link" | null;

function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<ActionResult>, onOk?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) return setError(result.message);
      onOk?.();
    });
  }
  return { pending, error, setError, startTransition, run };
}

/** `today` comes from the server (São Paulo). */
export function DebtRow({ debt, today }: { debt: DebtListItem; today: string }) {
  const [panel, setPanel] = useState<Panel>(null);
  const [manual, setManual] = useState({ amount: "", date: today });
  const [candidates, setCandidates] = useState<DebtCandidate[] | null>(null);
  const { pending, error, setError, startTransition, run } = useAction();
  const close = useCallback(() => setPanel(null), []);
  const open = debt.status === "open";
  const overdue = isOverdue(debt, today);
  const progress = Math.min(100, Math.round((debt.paid / debt.amount) * 100));

  function openLink() {
    setPanel("link");
    setCandidates(null);
    setError(null);
    startTransition(async () => {
      const result = await listDebtCandidates(debt.id);
      if (!result.ok) return setError(result.message);
      setCandidates(result.candidates);
    });
  }

  if (panel === "edit") {
    return (
      <li className="py-3">
        <DebtForm debt={debt} today={today} onDone={close} />
      </li>
    );
  }

  return (
    <li className={`space-y-2 py-3 text-sm ${pending ? "opacity-60" : ""} ${open ? "" : "text-zinc-500"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{debt.name}</span>
        {debt.status === "settled" && <span className="rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-800">quitada</span>}
        {debt.status === "closed" && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs">encerrada</span>}
        {overdue && <span className="rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-700">vencida</span>}
        {debt.dueDate && <span className="text-zinc-500">vence {formatIsoDate(debt.dueDate)}</span>}
        <span className="ml-auto tabular-nums">
          {open ? (
            <>
              falta <strong>{formatBRL(debt.remaining)}</strong> de {formatBRL(debt.amount)}
            </>
          ) : (
            formatBRL(debt.amount)
          )}
        </span>
      </div>

      {debt.paid > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
          <div className="h-full bg-green-600" style={{ width: `${progress}%` }} />
        </div>
      )}

      <p className="text-xs text-zinc-500">
        {debt.pattern ? (
          <>
            Inbox: {debt.matchType === "regex" ? "regex" : "contém"} <code className="rounded bg-zinc-100 px-1">{debt.pattern}</code>, qualquer valor
          </>
        ) : (
          <>Inbox: só no valor exato do que falta</>
        )}
        {" · "}desde {formatIsoDate(debt.startDate)}
      </p>

      {debt.payments.length > 0 && (
        <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-100">
          {debt.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-2 py-1">
              <span className="w-20 text-zinc-500 tabular-nums">{formatIsoDate(p.date)}</span>
              <span className="min-w-0 flex-1 truncate" title={p.transaction?.description}>
                {p.transaction ? (
                  <>
                    {p.transaction.description}
                    <AccountName
                      name={p.transaction.accountName}
                      color={p.transaction.accountColor}
                      className="ml-2 align-middle text-xs text-zinc-500"
                    />
                  </>
                ) : (
                  <span className="text-zinc-500">Registrado à mão</span>
                )}
              </span>
              <span className="w-24 text-right tabular-nums">{formatBRL(p.amount)}</span>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => removeDebtPayment(p.id))}
                className="text-xs text-zinc-400 hover:text-red-600"
                title="Remover este pagamento"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        {open && (
          <>
            <Button size="sm" variant="outline" disabled={pending} onClick={openLink}>
              Vincular transação
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => setPanel(panel === "manual" ? null : "manual")}>
              Pagamento à mão
            </Button>
          </>
        )}
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => setPanel("edit")}>
          Editar
        </Button>
        {debt.status !== "settled" && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (open && !window.confirm(`Encerrar "${debt.name}" com ${formatBRL(debt.remaining)} em aberto?`)) return;
              run(() => setDebtClosed(debt.id, open));
            }}
          >
            {open ? "Encerrar" : "Reabrir"}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          className="text-red-600"
          onClick={() => {
            if (window.confirm(`Excluir "${debt.name}" e os pagamentos registrados? As transações não mudam.`)) run(() => deleteDebt(debt.id));
          }}
        >
          Excluir
        </Button>
      </div>

      {panel === "manual" && (
        <form
          className="flex flex-wrap items-end gap-2 rounded-md bg-zinc-50 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addManualPayment(debt.id, manual.amount, manual.date), () => {
              setManual({ amount: "", date: today });
              setPanel(null);
            });
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-xs text-zinc-600">Valor</span>
            <input
              inputMode="decimal"
              required
              placeholder="0,00"
              value={manual.amount}
              onChange={(e) => setManual({ ...manual, amount: e.target.value })}
              className="input w-32"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-zinc-600">Data</span>
            <input type="date" required value={manual.date} onChange={(e) => setManual({ ...manual, date: e.target.value })} className="input" />
          </label>
          <Button type="submit" size="sm" disabled={pending}>
            Registrar
          </Button>
          <span className="text-xs text-zinc-500">Dinheiro ou conta fora do app.</span>
        </form>
      )}

      {panel === "link" && (
        <div className="space-y-2 rounded-md bg-zinc-50 p-3">
          <p className="text-xs text-zinc-600">
            {debt.direction === "in" ? "Entradas" : "Saídas"} desde {formatIsoDate(debt.startDate)} que não pagam outra pendência. O valor
            inteiro da transação abate.
          </p>
          {candidates === null ? (
            <p className="text-xs text-zinc-500">Carregando…</p>
          ) : candidates.length === 0 ? (
            <p className="text-xs text-zinc-500">Nenhuma transação disponível.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto">
              {candidates.map((tx) => (
                <li key={tx.id} className="flex flex-wrap items-center gap-3 py-1.5">
                  <span className="w-20 text-zinc-500 tabular-nums">{formatIsoDate(tx.date)}</span>
                  <span className="min-w-0 flex-1 truncate" title={tx.description}>
                    {tx.description}
                    <AccountName name={tx.accountName} color={tx.accountColor} className="ml-2 align-middle text-xs text-zinc-500" />
                  </span>
                  <span className="w-24 text-right tabular-nums">{formatBRL(tx.amount)}</span>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => linkDebtPayment(debt.id, tx.id), close)}>
                    É esta
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="ghost" onClick={close}>
            Fechar
          </Button>
        </div>
      )}

      {error && <p className="text-red-600">{error}</p>}
    </li>
  );
}
