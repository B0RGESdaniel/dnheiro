"use client";

import { Ellipsis } from "lucide-react";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import {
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
import { DebtDialog, ManualPaymentDialog } from "./debt-form";

type Panel = "link" | null;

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
  const [candidates, setCandidates] = useState<DebtCandidate[] | null>(null);
  const [dialog, setDialog] = useState<"payment" | "edit" | null>(null);
  const { pending, error, setError, startTransition, run } = useAction();
  const confirm = useConfirm();
  const open = debt.status === "open";
  const overdue = isOverdue(debt, today);
  const progress = Math.min(100, Math.round((debt.paid / debt.amount) * 100));

  const closePanel = () => setPanel(null);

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

  return (
    <li className={`space-y-2 py-3 text-sm ${pending ? "opacity-60" : ""} ${open ? "" : "text-muted-foreground"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{debt.name}</span>
        {debt.split && (
          <span className="rounded bg-positive-soft px-1.5 py-0.5 text-xs text-positive" title="Despesa dividida: os pagamentos não contam como receita">
            rateio
          </span>
        )}
        {debt.status === "settled" && <span className="rounded bg-positive-soft px-1.5 py-0.5 text-xs text-positive">quitada</span>}
        {debt.status === "closed" && <span className="rounded bg-muted px-1.5 py-0.5 text-xs">encerrada</span>}
        {overdue && <span className="rounded bg-negative-soft px-1.5 py-0.5 text-xs text-negative">vencida</span>}
        {debt.dueDate && <span className="text-muted-foreground">vence {formatIsoDate(debt.dueDate)}</span>}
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
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full bg-positive-strong" style={{ width: `${progress}%` }} />
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {debt.pattern ? (
          <>
            Inbox: {debt.matchType === "regex" ? "regex" : "contém"} <code className="rounded bg-muted px-1">{debt.pattern}</code>, qualquer valor
          </>
        ) : (
          <>Inbox: só no valor exato do que falta</>
        )}
        {" · "}desde {formatIsoDate(debt.startDate)}
      </p>

      {debt.payments.length > 0 && (
        <ul className="divide-y divide-divider rounded-md border border-divider">
          {debt.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-2 py-1">
              <span className="w-20 text-muted-foreground tabular-nums">{formatIsoDate(p.date)}</span>
              <span className="min-w-0 flex-1 truncate" title={p.transaction?.description}>
                {p.transaction ? (
                  <>
                    {p.transaction.description}
                    <AccountName
                      name={p.transaction.accountName}
                      color={p.transaction.accountColor}
                      className="ml-2 align-middle text-xs text-muted-foreground"
                    />
                  </>
                ) : (
                  <span className="text-muted-foreground">Registrado à mão</span>
                )}
              </span>
              <span className="w-24 text-right tabular-nums">{formatBRL(p.amount)}</span>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => removeDebtPayment(p.id))}
                className="text-xs text-muted-foreground hover:text-destructive"
                title="Remover este pagamento"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {open && (
          <Button size="sm" variant="outline" disabled={pending} onClick={openLink}>
            Vincular transação
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" disabled={pending} aria-label={`Mais ações para ${debt.name}`}>
              <Ellipsis aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {open && <DropdownMenuItem onSelect={() => setDialog("payment")}>Pagamento à mão</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => setDialog("edit")}>Editar</DropdownMenuItem>
            {debt.status !== "settled" && (
              <DropdownMenuItem
                onSelect={async () => {
                  if (open && !(await confirm({ title: `Encerrar "${debt.name}" com ${formatBRL(debt.remaining)} em aberto?`, description: "Dá para reabrir depois.", action: "Encerrar" }))) return;
                  run(() => setDebtClosed(debt.id, open));
                }}
              >
                {open ? "Encerrar" : "Reabrir"}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={async () => {
                const confirmed = await confirm({
                  title: `Excluir "${debt.name}"?`,
                  description: "Os pagamentos registrados saem junto. As transações não mudam.",
                  action: "Excluir",
                  destructive: true,
                });
                if (confirmed) run(() => deleteDebt(debt.id));
              }}
            >
              Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* Opened from the menu: a dialog can't live inside the menu, which unmounts as it closes. */}
        {open && <ManualPaymentDialog debt={debt} today={today} open={dialog === "payment"} onOpenChange={(next) => setDialog(next ? "payment" : null)} />}
        <DebtDialog debt={debt} today={today} open={dialog === "edit"} onOpenChange={(next) => setDialog(next ? "edit" : null)} />
      </div>

      {panel === "link" && (
        <div className="space-y-2 rounded-md bg-sunken p-3">
          <p className="text-xs text-soft">
            {debt.direction === "in" ? "Entradas" : "Saídas"} desde {formatIsoDate(debt.startDate)} que não pagam outra pendência. O valor
            inteiro da transação abate.
          </p>
          {candidates === null ? (
            <p className="text-xs text-muted-foreground">Carregando…</p>
          ) : candidates.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma transação disponível.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-divider overflow-y-auto">
              {candidates.map((tx) => (
                <li key={tx.id} className="flex flex-wrap items-center gap-3 py-1.5">
                  <span className="w-20 text-muted-foreground tabular-nums">{formatIsoDate(tx.date)}</span>
                  <span className="min-w-0 flex-1 truncate" title={tx.description}>
                    {tx.description}
                    <AccountName name={tx.accountName} color={tx.accountColor} className="ml-2 align-middle text-xs text-muted-foreground" />
                  </span>
                  <span className="w-24 text-right tabular-nums">{formatBRL(tx.amount)}</span>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => linkDebtPayment(debt.id, tx.id), closePanel)}>
                    É esta
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="ghost" onClick={closePanel}>
            Fechar
          </Button>
        </div>
      )}

      {error && <p className="text-destructive">{error}</p>}
    </li>
  );
}
