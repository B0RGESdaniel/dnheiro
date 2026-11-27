"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  endBeforePeriod,
  linkOccurrence,
  rejectOccurrences,
  skipPeriod,
  type ActionResult,
} from "@/features/recurring/actions";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate, formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { linkDebtPayment, rejectDebtSuggestion, setDebtClosed, setDebtDueDate } from "@/features/debts/actions";
import { acceptProjectSuggestion, rejectProjectSuggestion } from "@/features/projects/actions";
import { investmentLabel } from "@/features/investments/investments";
import { allocateWholeInvestment, dismissInvestment } from "@/features/reserves/actions";
import { pairTransfer, rejectTransfer } from "@/features/transfers/actions";
import type { InboxItem, InboxTransaction } from "../queries";

const periodLabel = (period: string) => (period.length === 4 ? period : formatYearMonth(period));

function TxLine({ tx, children }: { tx: InboxTransaction; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-1.5 text-sm">
      <span className="w-20 text-muted-foreground tabular-nums">{formatIsoDate(tx.date)}</span>
      <span className="min-w-0 flex-1 truncate" title={tx.description}>
        {tx.description}
        <AccountName name={tx.accountName} color={tx.accountColor} className="ml-2 align-middle text-xs text-muted-foreground" />
      </span>
      <span className="w-24 text-right tabular-nums">{formatBRL(tx.amount)}</span>
      {children}
    </li>
  );
}

export function InboxItemCard({ item }: { item: InboxItem }) {
  if (item.kind === "transfer") return <TransferCard item={item} />;
  if (item.kind === "project") return <ProjectCard item={item} />;
  if (item.kind === "debt") return <DebtPaymentCard item={item} />;
  if (item.kind === "debt-overdue") return <DebtOverdueCard item={item} />;
  if (item.kind === "investment") return <InvestmentCard item={item} />;
  return <RecurringItemCard item={item} />;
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

function TransferCard({ item }: { item: Extract<InboxItem, { kind: "transfer" }> }) {
  const { pending, error, run } = useAction();
  const { outflow, inflows } = item;
  return (
    <li className={`space-y-2 rounded-lg border border-border p-4 ${pending ? "opacity-60" : ""}`}>
      <p className="text-sm">
        <span className="font-medium">Transferência entre suas contas?</span>
        <span className="text-muted-foreground">
          {" "}
          · {formatBRL(-outflow.amount)} saiu de {outflow.accountName}
        </span>
      </p>
      <ul>
        <TxLine tx={outflow} />
      </ul>
      <p className="text-sm text-soft">
        {inflows.length > 1 ? "Entrou o mesmo valor em mais de uma conta. Qual é a outra ponta?" : "A mesma entrada combina com outra saída. É esta a outra ponta?"}
      </p>
      <ul className="divide-y divide-divider">
        {inflows.map((tx) => (
          <TxLine key={tx.id} tx={tx}>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => pairTransfer(outflow.id, tx.id))}>
              É esta
            </Button>
          </TxLine>
        ))}
      </ul>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => run(() => rejectTransfer(outflow.id, inflows.map((t) => t.id)))}
      >
        Não é transferência
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

function ProjectCard({ item }: { item: Extract<InboxItem, { kind: "project" }> }) {
  const { pending, error, run } = useAction();
  const { transaction: tx, projects } = item;
  const single = projects.length === 1 ? projects[0] : undefined;
  return (
    <li className={`space-y-2 rounded-lg border border-border p-4 ${pending ? "opacity-60" : ""}`}>
      <p className="text-sm">
        <span className="font-medium">
          {single ? `É do projeto ${single.name}?` : "É de algum destes projetos?"}
        </span>
        <span className="text-muted-foreground">
          {" "}
          · {tx.amount > 0 ? "entrada" : "saída"} de {formatBRL(Math.abs(tx.amount))}
        </span>
      </p>
      <ul>
        <TxLine tx={tx} />
      </ul>
      <div className="flex flex-wrap gap-2">
        {projects.map((p) => (
          <Button key={p.id} size="sm" variant={single ? "default" : "outline"} disabled={pending} onClick={() => run(() => acceptProjectSuggestion(tx.id, p.id))}>
            <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: p.color }} />
            {single ? "Sim, é do projeto" : p.name}
          </Button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => rejectProjectSuggestion(tx.id, projects.map((p) => p.id)))}
        >
          {single ? "Não é" : "Nenhum"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

function InvestmentCard({ item }: { item: Extract<InboxItem, { kind: "investment" }> }) {
  const { pending, error, run } = useAction();
  const { investment: inv, reserves } = item;
  return (
    <li className={`space-y-2 rounded-lg border border-border p-4 ${pending ? "opacity-60" : ""}`}>
      <p className="text-sm">
        <span className="font-medium">{investmentLabel(inv)}</span>
        <span className="text-muted-foreground">
          {" "}
          · saldo {formatBRL(inv.balance)}
          {inv.investedAmount !== null && ` · aplicado ${formatBRL(inv.investedAmount)}`} · apareceu em {formatIsoDate(inv.firstSeen)}
        </span>
      </p>
      <p className="text-sm text-soft">
        Investimento novo. É de qual reserva? (Para dividir entre reservas, use a tela Reservas.)
      </p>
      <div className="flex flex-wrap gap-2">
        {reserves.map((r) => (
          <Button key={r.id} size="sm" variant="outline" disabled={pending} onClick={() => run(() => allocateWholeInvestment(inv.id, r.id))}>
            {r.name}
          </Button>
        ))}
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => dismissInvestment(inv.id))}>
          Nenhum
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

const debtLabel = (direction: "in" | "out") => (direction === "in" ? "a receber" : "a pagar");

function DebtPaymentCard({ item }: { item: Extract<InboxItem, { kind: "debt" }> }) {
  const { pending, error, run } = useAction();
  const { transaction: tx, debts } = item;
  const paid = Math.abs(tx.amount);
  const single = debts.length === 1 ? debts[0] : undefined;
  const effect = (remaining: number) =>
    paid >= remaining ? "quita" : `abate ${formatBRL(paid)}, ficam ${formatBRL(remaining - paid)}`;
  return (
    <li className={`space-y-2 rounded-lg border border-border p-4 ${pending ? "opacity-60" : ""}`}>
      <p className="text-sm">
        <span className="font-medium">
          {single ? `É pagamento de "${single.name}"?` : "É pagamento de alguma destas pendências?"}
        </span>
        {single && (
          <span className="text-muted-foreground">
            {" "}
            · {debtLabel(single.direction)} · falta {formatBRL(single.remaining)} de {formatBRL(single.amount)} · {effect(single.remaining)}
          </span>
        )}
      </p>
      <ul>
        <TxLine tx={tx} />
      </ul>
      <div className="flex flex-wrap gap-2">
        {debts.map((d) => (
          <Button
            key={d.id}
            size="sm"
            variant={single ? "default" : "outline"}
            disabled={pending}
            title={single ? undefined : `Falta ${formatBRL(d.remaining)}: ${effect(d.remaining)}`}
            onClick={() => run(() => linkDebtPayment(d.id, tx.id))}
          >
            {single ? "Sim, é pagamento" : d.name}
          </Button>
        ))}
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => rejectDebtSuggestion(tx.id, debts.map((d) => d.id)))}>
          {single ? "Não é" : "Nenhuma"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

function DebtOverdueCard({ item }: { item: Extract<InboxItem, { kind: "debt-overdue" }> }) {
  const { pending, error, run } = useAction();
  const [dueDate, setDueDate] = useState("");
  const { debt } = item;
  return (
    <li className={`space-y-2 rounded-lg border border-border p-4 ${pending ? "opacity-60" : ""}`}>
      <p className="text-sm">
        <span className="font-medium">{debt.name}</span>
        <span className="text-muted-foreground">
          {" "}
          · {debtLabel(debt.direction)} · venceu em {formatIsoDate(debt.dueDate)} · falta {formatBRL(debt.remaining)}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="Novo vencimento"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="input w-40 py-1"
        />
        <Button size="sm" variant="outline" disabled={pending || !dueDate} onClick={() => run(() => setDebtDueDate(debt.id, dueDate))}>
          Adiar
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setDebtDueDate(debt.id, ""))}>
          Tirar a data
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Encerrar "${debt.name}" com ${formatBRL(debt.remaining)} em aberto?`)) run(() => setDebtClosed(debt.id, true));
          }}
        >
          Encerrar
        </Button>
        <Link href="/planning/debts" className="text-sm underline">
          Registrar pagamento
        </Link>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

function RecurringItemCard({ item }: { item: Exclude<InboxItem, { kind: "transfer" | "project" | "debt" | "debt-overdue" | "investment" }> }) {
  const { pending, error, run } = useAction();
  const [picking, setPicking] = useState(false);
  const { expense, period } = item;
  const link = (txId: string, updateAmount = false) =>
    run(() => linkOccurrence(txId, expense.chargeId, period, { updateAmount }));

  const title = (
    <p className="text-sm">
      <span className="font-medium">{expense.name}</span>
      <span className="text-muted-foreground">
        {" "}
        · {periodLabel(period)} · esperado {formatBRL(expense.expectedAmount)}
      </span>
    </p>
  );

  return (
    <li className={`space-y-2 rounded-lg border border-border p-4 ${pending ? "opacity-60" : ""}`}>
      {title}

      {item.kind === "ambiguous" && (
        <>
          <p className="text-sm text-soft">Mais de uma transação bate. Qual é a deste período?</p>
          <ul className="divide-y divide-divider">
            {item.transactions.map((tx) => (
              <TxLine key={tx.id} tx={tx}>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => link(tx.id)}>
                  É esta
                </Button>
              </TxLine>
            ))}
          </ul>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => run(() => rejectOccurrences(item.transactions.map((t) => t.id), expense.id))}
          >
            Nenhuma é (são avulsas)
          </Button>
        </>
      )}

      {item.kind === "check" && (
        <>
          <p className="text-sm text-soft">
            {item.reason === "amount"
              ? `No dia, mas com valor diferente de ${formatBRL(expense.expectedAmount)}. É a deste período?`
              : "Valor bate, mas fora da margem de dias. É a deste período?"}
          </p>
          <ul>
            <TxLine tx={item.transaction} />
          </ul>
          <div className="flex flex-wrap gap-2">
            {item.reason === "amount" ? (
              <>
                <Button size="sm" disabled={pending} onClick={() => link(item.transaction.id, true)}>
                  Sim, o valor mudou
                </Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => link(item.transaction.id)}>
                  Sim, só este período
                </Button>
              </>
            ) : (
              <Button size="sm" disabled={pending} onClick={() => link(item.transaction.id)}>
                Sim, é esta
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => run(() => rejectOccurrences([item.transaction.id], expense.id))}
            >
              Não, é avulsa
            </Button>
          </div>
        </>
      )}

      {item.kind === "missing" && (
        <>
          <p className="text-sm text-soft">
            Não apareceu em {formatIsoDate(item.expected)} (nem perto disso, com o padrão e o valor esperados).
          </p>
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
              onClick={() => {
                if (window.confirm(`Encerrar "${expense.name}"? Ela deixa de ser esperada a partir de ${periodLabel(period)}.`)) {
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
                  <TxLine key={tx.id} tx={tx}>
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => link(tx.id)}>
                      É esta
                    </Button>
                  </TxLine>
                ))}
              </ul>
            ))}
        </>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}
