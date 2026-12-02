"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { endBeforePeriod, linkOccurrence, skipPeriod, type ActionResult } from "@/features/recurring/actions";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate, formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { InboxTransaction, StandaloneItem } from "../items";

const periodLabel = (period: string) => (period.length === 4 ? period : formatYearMonth(period));

/** A card on top of the Inbox: a decision with no transaction to open. */
export function StandaloneCard({ item }: { item: StandaloneItem }) {
  return <MissingCard item={item} />;
}

/** The card frame: title row (with a note on the right), then the content. */
export function InboxCard({ title, note, pending = false, children }: { title: string; note?: ReactNode; pending?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className={`card space-y-2 ${pending ? "opacity-60" : ""}`}>
      <h2 className="flex items-baseline justify-between gap-2 text-[13px] font-medium text-soft">
        {title}
        {note && <span className="text-xs font-normal text-muted-foreground">{note}</span>}
      </h2>
      {children}
    </section>
  );
}

function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.message);
    });
  }
  return { pending, error, run };
}

function MissingCard({ item }: { item: Extract<StandaloneItem, { kind: "missing" }> }) {
  const { pending, error, run } = useAction();
  const [picking, setPicking] = useState(false);
  const confirm = useConfirm();
  const { expense, period } = item;
  const link = (txId: string) => run(() => linkOccurrence(txId, expense.chargeId, period));

  return (
    <InboxCard title="Recorrente não apareceu" note={periodLabel(period)} pending={pending}>
      <p className="text-sm">
        <span className="font-medium">{expense.name}</span>
        <span className="text-muted-foreground tabular-nums"> · esperado {formatBRL(expense.expectedAmount)}</span>
      </p>
      <p className="text-xs text-muted-foreground">Esperado em {formatIsoDate(item.expected)}. Nenhuma transação parecida perto dessa data.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={pending} onClick={() => setPicking((p) => !p)}>
          Escolher a transação
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => skipPeriod(expense.id, period))}>
          Não teve neste período
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={async () => {
            const confirmed = await confirm({
              title: `Encerrar "${expense.name}"?`,
              description: `Deixa de ser esperada a partir de ${periodLabel(period)}.`,
              action: "Encerrar",
            });
            if (confirmed) {
              run(() => endBeforePeriod(expense.id, period));
            }
          }}
        >
          Foi cancelada
        </Button>
      </div>
      {picking &&
        (item.candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">{expense.direction === "in" ? "Nenhuma entrada" : "Nenhuma saída"} sem vínculo perto dessa data.</p>
        ) : (
          <ul className="max-h-72 divide-y divide-divider overflow-y-auto">
            {item.candidates.map((tx) => (
              <CandidateLine key={tx.id} tx={tx}>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => link(tx.id)}>
                  É esta
                </Button>
              </CandidateLine>
            ))}
          </ul>
        ))}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </InboxCard>
  );
}

function CandidateLine({ tx, children }: { tx: InboxTransaction; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2 py-1.5 text-xs">
      <span className="min-w-0 flex-1">
        <span className="block truncate" title={tx.description}>
          {tx.description}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {formatIsoDate(tx.date)} · <AccountName name={tx.accountName} color={tx.accountColor} />
        </span>
      </span>
      <span className="tabular-nums">{formatBRL(tx.amount)}</span>
      {children}
    </li>
  );
}
