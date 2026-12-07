"use client";

import { usePrivacy } from "@/features/privacy/use-privacy";
import { formatMoney, maskMoney } from "@/features/privacy/privacy";
import { useState, useTransition } from "react";
import { ColorDot } from "@/components/color-dot";
import { AccountName } from "@/features/accounts/components/account-name";
import { acceptProjectSuggestion, rejectProjectSuggestion } from "@/features/projects/actions";
import { linkOccurrence, rejectOccurrences } from "@/features/recurring/actions";
import { linkSettlement, rejectSettlement } from "@/features/splits/actions";
import { markReviewed, setTransactionKind } from "@/features/transactions/actions";
import { pairTransfer, rejectTransfer } from "@/features/transfers/actions";
import { formatIsoDate, formatYearMonth } from "@/lib/dates";
import type { ReviewQuestion, ReviewSplit } from "../items";
import { Money } from "@/features/privacy/components/money";

type Result = { ok: true } | { ok: false; message: string };

const periodLabel = (period: string) => (period.length === 4 ? period : formatYearMonth(period));

/**
 * Revisão's questions about one transaction, on top of its side panel. Answering one is a
 * decision about the transaction: it also counts as reviewing it.
 */
export function TransactionQuestions({
  transactionId,
  amount,
  questions,
  onAnswered,
}: {
  transactionId: string;
  amount: number;
  questions: ReviewQuestion[];
  onAnswered: () => void;
}) {
  const [answered, setAnswered] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const open = questions.filter((q) => !answered.includes(q.key));
  if (open.length === 0 && !error) return null;

  function answer(key: string, action: () => Promise<Result>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) return setError(result.message);
      setAnswered((keys) => [...keys, key]);
      await markReviewed([transactionId]);
      onAnswered();
    });
  }

  return (
    <div className={`space-y-3 ${pending ? "opacity-60" : ""}`}>
      {open.map((q) => (
        <div key={q.key} className="space-y-2.5 rounded-lg bg-brand-soft p-3 text-sm">
          <Question question={q} transactionId={transactionId} amount={amount} pending={pending} answer={(action) => answer(q.key, action)} />
        </div>
      ))}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

type QuestionProps = {
  question: ReviewQuestion;
  transactionId: string;
  amount: number;
  pending: boolean;
  answer: (action: () => Promise<Result>) => void;
};

function Question({ question: q, transactionId: id, amount, pending, answer }: QuestionProps) {
  const hidden = usePrivacy();
  switch (q.kind) {
    case "recurring": {
      const link = (updateAmount = false) => answer(() => linkOccurrence(id, q.expense.chargeId, q.period, { updateAmount }));
      const reject = () => answer(() => rejectOccurrences([id], q.expense.id));
      return (
        <>
          <p className="font-medium">
            É {q.expense.name} de {periodLabel(q.period)}?
          </p>
          {q.reason === "amount" && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-soft tabular-nums">
              <dt>Esperado</dt>
              <dd><Money cents={q.expense.expectedAmount} /></dd>
              <dt>Veio</dt>
              <dd><Money cents={Math.abs(amount)} /></dd>
            </dl>
          )}
          {q.reason === "date" && <p className="text-xs text-soft">O valor bate, mas veio fora da data esperada.</p>}
          {q.reason === "ambiguous" && (
            <p className="text-xs text-soft">
              {q.others === 1 ? "Outra transação também pode ser" : `Outras ${q.others} transações também podem ser`}. Confirmar esta tira a pergunta delas.
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {q.reason === "amount" ? (
              <>
                <button type="button" disabled={pending} onClick={() => link(true)} className="btn-primary px-3 py-1 text-xs">
                  Sim, o valor mudou
                </button>
                <button type="button" disabled={pending} onClick={() => link()} className="btn-secondary bg-card px-3 py-1 text-xs">
                  Sim, só neste período
                </button>
              </>
            ) : (
              <button type="button" disabled={pending} onClick={() => link()} className="btn-primary px-3 py-1 text-xs">
                Sim, é
              </button>
            )}
            <button type="button" disabled={pending} onClick={reject} className="btn-secondary bg-card px-3 py-1 text-xs">
              Não, é avulsa
            </button>
          </div>
        </>
      );
    }

    case "transfer":
      return (
        <>
          <p className="font-medium">Transferência entre suas contas?</p>
          <p className="text-xs text-soft">{q.inflows.length > 1 ? "Entrou o mesmo valor em mais de uma conta. Qual é a outra ponta?" : "É esta a outra ponta?"}</p>
          <ul className="divide-y divide-divider rounded-md bg-card">
            {q.inflows.map((tx) => (
              <li key={tx.id} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                <span className="min-w-0 flex-1">
                  <span className="block truncate" title={tx.description}>
                    {tx.description}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatIsoDate(tx.date)} · <AccountName name={tx.accountName} color={tx.accountColor} />
                  </span>
                </span>
                <button type="button" disabled={pending} onClick={() => answer(() => pairTransfer(id, tx.id))} className="btn-secondary bg-card shrink-0 px-2.5 py-1 text-xs">
                  É esta
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={pending}
            onClick={() => answer(() => rejectTransfer(id, q.inflows.map((t) => t.id)))}
            className="btn-secondary bg-card px-3 py-1 text-xs"
          >
            Não é transferência
          </button>
        </>
      );

    case "project": {
      const [single] = q.projects.length === 1 ? q.projects : [];
      return (
        <>
          <p className="font-medium">{single ? `É da tag ${single.name}?` : "É de alguma destas tags?"}</p>
          <div className="flex flex-wrap gap-1.5">
            {q.projects.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={pending}
                onClick={() => answer(() => acceptProjectSuggestion(id, p.id))}
                className={`${single ? "btn-primary" : "btn-secondary"} inline-flex items-center gap-1.5 px-3 py-1 text-xs`}
              >
                <ColorDot color={p.color} className="size-1.5" />
                {single ? "Sim, é" : p.name}
              </button>
            ))}
            <button
              type="button"
              disabled={pending}
              onClick={() => answer(() => rejectProjectSuggestion(id, q.projects.map((p) => p.id)))}
              className="btn-secondary bg-card px-3 py-1 text-xs"
            >
              {single ? "Não é" : "Nenhuma"}
            </button>
          </div>
        </>
      );
    }

    case "settlement": {
      const [single] = q.splits.length === 1 ? q.splits : [];
      return (
        <>
          <p className="font-medium">{single ? `É o acerto de "${single.description}"?` : "É o acerto de alguma destas divisões?"}</p>
          {single && <p className="text-xs text-soft tabular-nums">{settlementLine(single, amount, hidden)}</p>}
          <div className="flex flex-wrap gap-1.5">
            {q.splits.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={pending}
                title={single ? undefined : settlementLine(s, amount, hidden)}
                onClick={() => answer(() => linkSettlement(s.id, id))}
                className={`${single ? "btn-primary" : "btn-secondary"} px-3 py-1 text-xs`}
              >
                {single ? "Sim, é" : s.description}
              </button>
            ))}
            <button
              type="button"
              disabled={pending}
              onClick={() => answer(() => rejectSettlement(id, q.splits.map((s) => s.id)))}
              className="btn-secondary bg-card px-3 py-1 text-xs"
            >
              {single ? "Não é" : "Nenhuma"}
            </button>
          </div>
        </>
      );
    }

    case "income": {
      const markIncome = async (): Promise<Result> =>
        (await setTransactionKind(id, "income")).ok ? { ok: true } : { ok: false, message: "Não foi possível marcar como renda" };
      return (
        <>
          <p className="font-medium">É renda?</p>
          <p className="text-xs text-soft">Se for reembolso ou estorno, deixe como regular: ele abate o gasto da categoria.</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" disabled={pending} onClick={() => answer(markIncome)} className="btn-primary px-3 py-1 text-xs">
              Sim, é renda
            </button>
            <button type="button" disabled={pending} onClick={() => answer(async () => ({ ok: true }))} className="btn-secondary bg-card px-3 py-1 text-xs">
              Não, é regular
            </button>
          </div>
        </>
      );
    }
  }
}

/** "dividida em 27/11 · falta R$ 7,00 de R$ 7,00 · quita" */
function settlementLine(split: ReviewSplit, amount: number, hidden: boolean): string {
  const money = (cents: number) => (hidden ? maskMoney(cents, "brl") : formatMoney(cents, "brl"));
  const paid = Math.abs(amount);
  const effect = paid >= split.remaining ? "quita" : `abate ${money(paid)}, ficam ${money(split.remaining - paid)}`;
  return `dividida em ${formatIsoDate(split.date).slice(0, 5)} · falta ${money(split.remaining)} de ${money(split.expected)} · ${effect}`;
}
