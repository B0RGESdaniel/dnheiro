"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { formatIsoDate } from "@/lib/dates";
import type { SyncIntent, SyncState } from "../state";
import { Money } from "@/features/privacy/components/money";

type PanelState = SyncState | { status: "cancelled"; intent: SyncIntent };

/** `children`: what sits under the header (when each bank was last read). */
export function SyncPanel({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<PanelState>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const [intent, setIntent] = useState<SyncIntent>("preview");
  const controller = useRef<AbortController | null>(null);
  const run = state.status === "preview" || state.status === "done" ? state.run : null;
  const results = run?.accounts ?? null;
  const totalNew = results?.reduce((n, r) => n + r.newCount, 0) ?? 0;

  async function start(next: SyncIntent) {
    const abort = new AbortController();
    controller.current = abort;
    setIntent(next);
    setPending(true);
    try {
      const response = await fetch("/api/data/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ intent: next }),
        signal: abort.signal,
      });
      setState((await response.json()) as SyncState);
      if (next === "sync") router.refresh();
    } catch (error) {
      if (abort.signal.aborted) {
        setState({ status: "cancelled", intent: next });
        if (next === "sync") router.refresh();
      } else {
        setState({ status: "error", message: error instanceof Error ? error.message : "Erro ao sincronizar" });
      }
    } finally {
      controller.current = null;
      setPending(false);
    }
  }

  return (
    <section aria-label="Open Finance" className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-48 flex-1">
          <h2 className="text-[13px] font-medium text-soft">Open Finance</h2>
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            O Meu Pluggy relê os bancos a cada 24h. Sincronizar traz o que for novo; repetir não duplica.
          </p>
        </div>
        {pending ? (
          <>
            <span className="text-sm text-muted-foreground">
              {intent === "preview" ? "Consultando…" : "Sincronizando…"}
            </span>
            <button type="button" onClick={() => controller.current?.abort()} className="btn-secondary px-2.5 py-1 text-xs">
              Cancelar
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => start("preview")} className="btn-secondary px-2.5 py-1 text-xs">
              Pré-visualizar
            </button>
            {state.status === "preview" && (
              <>
                <button type="button" onClick={() => setState({ status: "idle" })} className="btn-secondary px-2.5 py-1 text-xs">
                  Descartar prévia
                </button>
                <button type="button" onClick={() => start("sync")} className="btn-primary px-2.5 py-1 text-xs">
                  Sincronizar ({totalNew} novas)
                </button>
              </>
            )}
          </>
        )}
      </div>

      {children}

      {state.status === "cancelled" && !pending && (
        <p className="text-sm text-soft">
          {state.intent === "preview"
            ? "Prévia cancelada."
            : "Sincronização cancelada. As contas já processadas foram gravadas; a que estava em andamento termina de ser gravada inteira."}
        </p>
      )}
      {state.status === "error" && !pending && <p className="text-sm text-destructive">{state.message}</p>}
      {state.status === "done" && !pending && (
        <p className="rounded-md bg-positive-soft px-3 py-2 text-sm text-positive">
          {run?.cancelled ? "Sincronização interrompida" : "Sincronizado"}: {totalNew} transações novas
          {run && run.linkedPayments > 0 && ` · ${run.linkedPayments} pagamentos de fatura vinculados`}
          {run && run.pairedTransfers > 0 && ` · ${run.pairedTransfers} transferências entre contas detectadas`}
          {run && run.linkedRecurring > 0 && ` · ${run.linkedRecurring} recorrentes reconhecidos`}
          {run?.investments && !run.investments.error && (
            <>
              {" "}
              · {run.investments.active} investimentos (<Money cents={run.investments.total} />
              {run.investments.movements > 0 && `, ${run.investments.movements} movimentações`})
            </>
          )}
          .
        </p>
      )}
      {run?.investments?.error && !pending && (
        <p className="text-sm text-destructive">Investimentos: {run.investments.error}</p>
      )}
      {state.status === "preview" && !pending && run?.investments && !run.investments.error && (
        <p className="text-sm text-soft">
          {run.investments.active} investimentos com saldo, total <Money cents={run.investments.total} />.
        </p>
      )}

      {state.status === "preview" && !pending && run && run.pairedTransfers > 0 && (
        <p className="text-sm text-soft">
          {run.pairedTransfers} pares de transferência entre suas contas serão marcados (saem de Entradas e Saídas).
        </p>
      )}
      {state.status === "preview" && !pending && run && run.linkedPayments > 0 && (
        <p className="text-sm text-soft">
          {run.linkedPayments} pagamentos de fatura já importados serão vinculados às faturas.
        </p>
      )}
      {results && !pending && (
        <ul className="divide-y divide-divider text-sm">
          {results.map((r) => (
            <li key={r.accountId} className="space-y-1 py-2">
              <p>
                <span className="font-medium">{r.accountName}</span>
                {r.error ? (
                  <span className="ml-2 text-destructive">{r.error}</span>
                ) : (
                  <span className="ml-2 text-soft">
                    {r.newCount} novas · {r.existingCount} já existentes
                    {r.pendingCount > 0 && ` · ${r.pendingCount} pendentes`}
                    {r.carriedOver > 0 && ` · ${r.carriedOver} pendentes lançadas (mantêm categoria e vínculos)`}
                    {r.removedPending > 0 && ` · ${r.removedPending} pendentes removidas`}
                    {r.skippedByCutover > 0 && ` · ${r.skippedByCutover} ignoradas (período já importado de arquivo)`}
                    {r.bills > 0 && ` · ${r.bills} faturas`}
                    {r.from && ` · desde ${formatIsoDate(r.from)}`}
                  </span>
                )}
              </p>
              {state.status === "preview" && r.sample.length > 0 && (
                <ul className="pl-4 text-xs text-muted-foreground">
                  {r.sample.map((t, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="w-20">{formatIsoDate(t.date)}</span>
                      <span className="flex-1 truncate">
                        {t.description}
                        {t.kind === "transfer" && " (transferência)"}
                        {t.kind === "income" && " (renda)"}
                        {t.isPending && " (pendente)"}
                      </span>
                      <span className="tabular-nums"><Money cents={t.amount} /></span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
