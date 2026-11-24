"use client";

import { useActionState, useState } from "react";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { runSync, type SyncState } from "../actions";

const idle: SyncState = { status: "idle" };

export function SyncPanel() {
  const [state, dispatch, pending] = useActionState(runSync, idle);
  const [intent, setIntent] = useState<"preview" | "sync">("preview");
  const run = state.status === "preview" || state.status === "done" ? state.run : null;
  const results = run?.accounts ?? null;
  const totalNew = results?.reduce((n, r) => n + r.newCount, 0) ?? 0;

  return (
    <form action={dispatch} className="space-y-3 rounded-lg border border-zinc-200 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h2 className="font-semibold">Open Finance</h2>
          <p className="text-sm text-zinc-500">
            O Meu Pluggy atualiza os bancos a cada 24h. Sincronizar traz o que for novo; repetir não duplica.
          </p>
        </div>
        <button
          type="submit"
          name="intent"
          value="preview"
          onClick={() => setIntent("preview")}
          disabled={pending}
          className="btn-secondary"
        >
          {pending && intent === "preview" ? "Consultando…" : "Pré-visualizar"}
        </button>
        {state.status === "preview" && (
          <button
            type="submit"
            name="intent"
            value="sync"
            onClick={() => setIntent("sync")}
            disabled={pending}
            className="btn-primary"
          >
            {pending && intent === "sync" ? "Sincronizando…" : `Sincronizar (${totalNew} novas)`}
          </button>
        )}
      </div>

      {state.status === "error" && !pending && <p className="text-sm text-red-600">{state.message}</p>}
      {state.status === "done" && !pending && (
        <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">
          Sincronizado: {totalNew} transações novas
          {run && run.linkedPayments > 0 && ` · ${run.linkedPayments} pagamentos de fatura vinculados`}
          {run && run.pairedTransfers > 0 && ` · ${run.pairedTransfers} transferências entre contas detectadas`}
          {run && run.linkedRecurring > 0 && ` · ${run.linkedRecurring} despesas fixas reconhecidas`}
          {run && !run.investments.error && ` · ${run.investments.active} investimentos (${formatBRL(run.investments.total)})`}.
        </p>
      )}
      {run && run.investments.error && !pending && (
        <p className="text-sm text-red-600">Investimentos: {run.investments.error}</p>
      )}
      {state.status === "preview" && !pending && run && !run.investments.error && (
        <p className="text-sm text-zinc-600">
          {run.investments.active} investimentos com saldo, total {formatBRL(run.investments.total)}.
        </p>
      )}

      {state.status === "preview" && !pending && run && run.pairedTransfers > 0 && (
        <p className="text-sm text-zinc-600">
          {run.pairedTransfers} pares de transferência entre suas contas serão marcados (saem de Entradas e Saídas).
        </p>
      )}
      {state.status === "preview" && !pending && run && run.linkedPayments > 0 && (
        <p className="text-sm text-zinc-600">
          {run.linkedPayments} pagamentos de fatura já importados serão vinculados às faturas.
        </p>
      )}
      {results && !pending && (
        <ul className="divide-y divide-zinc-100 text-sm">
          {results.map((r) => (
            <li key={r.accountId} className="space-y-1 py-2">
              <p>
                <span className="font-medium">{r.accountName}</span>
                {r.error ? (
                  <span className="ml-2 text-red-600">{r.error}</span>
                ) : (
                  <span className="ml-2 text-zinc-600">
                    {r.newCount} novas · {r.existingCount} já existentes
                    {r.pendingCount > 0 && ` · ${r.pendingCount} pendentes`}
                    {r.removedPending > 0 && ` · ${r.removedPending} pendentes substituídas`}
                    {r.skippedByCutover > 0 && ` · ${r.skippedByCutover} ignoradas (período já importado de arquivo)`}
                    {r.bills > 0 && ` · ${r.bills} faturas`}
                    {r.from && ` · desde ${formatIsoDate(r.from)}`}
                  </span>
                )}
              </p>
              {state.status === "preview" && r.sample.length > 0 && (
                <ul className="pl-4 text-xs text-zinc-500">
                  {r.sample.map((t, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="w-20">{formatIsoDate(t.date)}</span>
                      <span className="flex-1 truncate">
                        {t.description}
                        {t.isTransfer && " (transferência)"}
                        {t.isPending && " (pendente)"}
                      </span>
                      <span className="tabular-nums">{formatBRL(t.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
