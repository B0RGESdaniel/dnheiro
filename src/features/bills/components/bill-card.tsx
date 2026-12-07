"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { getPaymentCandidates, linkBillPayment, unlinkBillPayment } from "../actions";
import type { BillListItem, PaymentCandidate } from "../queries";
import { BILL_STATUS_LABELS, type BillStatus } from "../status";
import { Money } from "@/features/privacy/components/money";
import { Button } from "@/components/ui/button";

const STATUS_STYLES: Record<BillStatus | "overdue", string> = {
  open: "bg-info-soft text-info",
  closed: "bg-warning-soft text-warning",
  partial: "bg-warning-soft text-warning",
  paid: "bg-positive-soft text-positive",
  overdue: "bg-negative-soft text-negative",
};

/** A bill's status badge; a closed bill past its due date shows as Vencida. */
export function BillStatusBadge({ status, overdue = false }: { status: BillStatus; overdue?: boolean }) {
  const late = overdue && status !== "paid";
  return (
    <span className={`rounded px-1.5 py-px text-xs font-normal whitespace-nowrap ${STATUS_STYLES[late ? "overdue" : status]}`}>
      {late ? "Vencida" : BILL_STATUS_LABELS[status]}
    </span>
  );
}

/** A past bill in the card's panel: total, status, its items, the linked payments and the link to one. */
export function BillCard({ bill, today }: { bill: BillListItem; today: string }) {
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
    <li className={`space-y-1.5 border-t border-divider py-2.5 text-[13px] first:border-t-0 ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span>vence {formatIsoDate(bill.dueDate).slice(0, 5)}</span>
        <BillStatusBadge status={bill.status} overdue={bill.dueDate < today} />
        <Link href={`/transactions?bill=${bill.id}`} className="ml-auto tabular-nums hover:underline" title="Ver os lançamentos">
          <Money cents={bill.totalAmount} />
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">
        fechou {formatIsoDate(bill.closeDate).slice(0, 5)} · {bill.transactionCount} {bill.transactionCount === 1 ? "lançamento" : "lançamentos"}
        {bill.paidAmount > 0 && owed > 0 && <> · falta <Money cents={owed} /></>}
      </p>

      {bill.payments.length > 0 && (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {bill.payments.map((p) => (
            <li key={p.id} className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate">
                pago {formatIsoDate(p.date).slice(0, 5)} · {p.description} · {p.accountName}
                {bill.payments.length > 1 && <span className="tabular-nums"> · <Money cents={-p.amount} /></span>}
              </span>
              <Button variant="link" onClick={() => unlink(p)} disabled={pending} className="text-xs font-normal text-muted-foreground hover:text-foreground">
                desvincular
              </Button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {bill.status !== "paid" && candidates === null && (
        <Button variant="outline" size="xs" onClick={openCandidates} disabled={pending}>
          Vincular pagamento
        </Button>
      )}

      {candidates !== null && (
        <div className="space-y-2 rounded-md bg-sunken p-2.5 text-xs">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">
              {exact.length > 0 && !showAll
                ? <>Saídas de <Money cents={bill.totalAmount} /> nas suas contas:</>
                : "Saídas das suas contas no período:"}
            </p>
            <Button variant="link" onClick={() => setCandidates(null)} className="text-xs font-normal text-muted-foreground underline">
              cancelar
            </Button>
          </div>
          {visible.length === 0 ? (
            <p className="text-muted-foreground">Nenhuma saída sem vínculo entre um mês antes do fechamento e 7 dias após o vencimento.</p>
          ) : (
            <ul className="divide-y divide-divider">
              {visible.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="text-muted-foreground">{formatIsoDate(c.date).slice(0, 5)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {c.description} <span className="text-muted-foreground">· {c.accountName}</span>
                  </span>
                  <span className={`tabular-nums ${c.exactAmount ? "font-semibold" : ""}`}><Money cents={-c.amount} /></span>
                  <Button variant="outline" size="xs" onClick={() => link(c.id)} disabled={pending}>
                    Vincular
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {exact.length > 0 && !showAll && (candidates?.length ?? 0) > exact.length && (
            <Button variant="link" onClick={() => setShowAll(true)} className="text-xs font-normal whitespace-normal text-muted-foreground underline">
              Mostrar outras saídas do período (pagamento parcial ou com outro valor)
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
