"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { getPaymentCandidates, linkBillPayment, unlinkBillPayment } from "../actions";
import type { BillListItem, PaymentCandidate } from "../queries";
import { BILL_STATUS_LABELS, type BillStatus } from "../status";

const STATUS_STYLES: Record<BillStatus, string> = {
  open: "bg-info-soft text-info",
  closed: "bg-warning-soft text-warning",
  partial: "bg-warning-soft text-warning",
  paid: "bg-positive-soft text-positive",
};

export function BillCard({ bill }: { bill: BillListItem }) {
  const [pending, startTransition] = useTransition();
  const [candidates, setCandidates] = useState<PaymentCandidate[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const owed = bill.totalAmount - bill.paidAmount;

  function openCandidates() {
    startTransition(async () => setCandidates(await getPaymentCandidates(bill.id)));
  }

  function link(transactionId: string) {
    setError(null);
    startTransition(async () => {
      if (!(await linkBillPayment(bill.id, transactionId)).ok) return setError("Não deu para vincular. Recarregue a página e tente de novo.");
      setCandidates(null);
      setShowAll(false);
    });
  }

  async function unlink(payment: BillListItem["payments"][number]) {
    const confirmed = await confirm({
      title: "Desvincular este pagamento?",
      description: `${payment.description}, de ${formatBRL(-payment.amount)}, deixa de pagar esta fatura e volta a contar como saída.`,
      action: "Desvincular",
      destructive: true,
    });
    if (!confirmed) return;
    setError(null);
    startTransition(async () => {
      if (!(await unlinkBillPayment(payment.id)).ok) setError("Não deu para desvincular. Recarregue a página e tente de novo.");
    });
  }

  const exact = candidates?.filter((c) => c.exactAmount) ?? [];
  const visible = showAll || exact.length === 0 ? (candidates ?? []) : exact;

  return (
    <li className={`space-y-3 rounded-lg border border-border p-4 ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className="font-semibold">Vence {formatIsoDate(bill.dueDate)}</h3>
        <span className="text-sm text-muted-foreground">fechou {formatIsoDate(bill.closeDate)}</span>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[bill.status]}`}>
          {BILL_STATUS_LABELS[bill.status]}
        </span>
        <span className="ml-auto text-lg tabular-nums">{formatBRL(bill.totalAmount)}</span>
      </div>

      <p className="text-sm text-soft">
        <Link href={`/transactions?bill=${bill.id}`} className="underline">
          {bill.transactionCount} {bill.transactionCount === 1 ? "lançamento" : "lançamentos"}
        </Link>
        {bill.paidAmount > 0 && owed > 0 && <> · falta {formatBRL(owed)}</>}
      </p>

      {bill.payments.length > 0 && (
        <ul className="space-y-1 text-sm">
          {bill.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3">
              <span className="text-muted-foreground">Pago em {formatIsoDate(p.date)}</span>
              <span className="min-w-0 flex-1 truncate">
                {p.description} <span className="text-muted-foreground">· {p.accountName}</span>
              </span>
              <span className="tabular-nums">{formatBRL(-p.amount)}</span>
              <button type="button" onClick={() => unlink(p)} disabled={pending} className="text-xs text-muted-foreground underline">
                desvincular
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {bill.status !== "paid" && candidates === null && (
        <button type="button" onClick={openCandidates} disabled={pending} className="btn-secondary">
          Vincular pagamento
        </button>
      )}

      {candidates !== null && (
        <div className="space-y-2 rounded-md bg-sunken p-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">
              {exact.length > 0 && !showAll
                ? `Saídas de ${formatBRL(bill.totalAmount)} nas suas contas:`
                : "Saídas das suas contas no período:"}
            </p>
            <button type="button" onClick={() => setCandidates(null)} className="text-xs text-muted-foreground underline">
              cancelar
            </button>
          </div>
          {visible.length === 0 ? (
            <p className="text-muted-foreground">Nenhuma saída sem vínculo entre um mês antes do fechamento e 7 dias após o vencimento.</p>
          ) : (
            <ul className="divide-y divide-divider">
              {visible.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-1.5">
                  <span className="w-20 text-muted-foreground">{formatIsoDate(c.date)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {c.description} <span className="text-muted-foreground">· {c.accountName}</span>
                  </span>
                  <span className={`tabular-nums ${c.exactAmount ? "font-semibold" : ""}`}>{formatBRL(-c.amount)}</span>
                  <button type="button" onClick={() => link(c.id)} disabled={pending} className="btn-secondary">
                    Vincular
                  </button>
                </li>
              ))}
            </ul>
          )}
          {exact.length > 0 && !showAll && (candidates?.length ?? 0) > exact.length && (
            <button type="button" onClick={() => setShowAll(true)} className="text-xs text-muted-foreground underline">
              Mostrar outras saídas do período (pagamento parcial ou com outro valor)
            </button>
          )}
        </div>
      )}
    </li>
  );
}
