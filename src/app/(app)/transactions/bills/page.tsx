import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { AccountName } from "@/features/accounts/components/account-name";
import { BillCard } from "@/features/bills/components/bill-card";
import { listBills } from "@/features/bills/queries";
import type { BillParts } from "@/features/cash-flow/projection";
import { getCardForecast } from "@/features/cash-flow/queries";
import { monthOf, PlanRow } from "@/features/installments/components/plan-row";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listCardOverviews, type CardOverview } from "@/features/month/overview-queries";
import { OPEN_BILL } from "@/features/transactions/filters";
import { listCategoryOptions } from "@/features/transactions/queries";
import { addMonths, formatIsoDate, todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

/** Bills shown ahead, the open one included. */
const CYCLES = 6;

export default function BillsPage({ searchParams }: PageProps<"/transactions/bills">) {
  return (
    <div className="space-y-8">
      <PageHeader title="Faturas" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <CardsView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CardsView({ searchParams }: Pick<PageProps<"/transactions/bills">, "searchParams">) {
  await requireSession();
  const { card: selected } = await searchParams;
  const cards = await listCardOverviews();
  if (cards.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nenhum cartão cadastrado. Adicione em{" "}
        <Link href="/settings" className="underline">
          Contas e cartões
        </Link>
        .
      </p>
    );
  }
  const card = cards.find((c) => c.id === selected) ?? cards[0]!;

  return (
    <>
      {cards.length > 1 && (
        <nav aria-label="Cartão" className="flex flex-wrap gap-1">
          {cards.map((c) => (
            <Link
              key={c.id}
              href={`/transactions/bills?card=${c.id}`}
              aria-current={c.id === card.id ? "page" : undefined}
              className={c.id === card.id ? "btn-primary" : "btn-secondary"}
            >
              {c.name}
            </Link>
          ))}
        </nav>
      )}
      <CardDetail card={card} />
    </>
  );
}

/** "atual R$ 1.200 · parcelas R$ 340 · fixos R$ 55", leaving out what's zero. */
function partsNote(parts: BillParts): string {
  return [
    ["atual", parts.open],
    ["parcelas", parts.installments],
    ["recorrentes", parts.fixed],
  ]
    .filter(([, value]) => Number(value) > 0)
    .map(([label, value]) => `${label} ${formatBRL(Number(value))}`)
    .join(" · ");
}

async function CardDetail({ card }: { card: CardOverview }) {
  const today = todayInSaoPaulo();
  const [forecast, bills, plans, categories] = await Promise.all([
    getCardForecast(card.id, addMonths(today, CYCLES + 1)),
    listBills(card.id),
    listInstallmentPlans(),
    listCategoryOptions(),
  ]);
  // Ending soonest first.
  const own = plans
    .filter((p) => p.accountId === card.id)
    .sort((a, b) => a.upcoming.at(-1)!.date.localeCompare(b.upcoming.at(-1)!.date));
  const remaining = own.reduce((sum, p) => sum + p.remainingAmount, 0);
  const lastDate = own.reduce<string | null>((max, p) => {
    const last = p.upcoming.at(-1)!.date;
    return !max || last > max ? last : max;
  }, null);
  const colorOf = new Map(categories.map((c) => [c.id, c.color]));

  return (
    <div className="space-y-10">
      <section aria-label="Agora" className="space-y-2 rounded-lg border border-border p-4">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <AccountName name={card.name} color={card.color} className="font-medium" />
          <span className="flex-1 text-sm text-muted-foreground">
            fatura atual{card.expectedClose && ` · fecha ${formatIsoDate(card.expectedClose)}`}
            {card.pendingCount > 0 && ` · ${card.pendingCount} pendentes`}
          </span>
          <span className="text-2xl tabular-nums">{formatBRL(card.openAmount)}</span>
        </p>
        <p>
          <Link href={`/transactions?account=${card.id}&bill=${OPEN_BILL}`} className="btn-secondary">
            Ver transações da fatura atual
          </Link>
        </p>
        {card.unpaid.map((bill) => (
          <p key={bill.id} className={`flex items-baseline gap-3 text-sm ${bill.overdue ? "text-negative" : "text-soft"}`}>
            <span className="flex-1">
              {bill.overdue ? "Fatura vencida em" : "Fatura fechada, a pagar até"} {formatIsoDate(bill.dueDate)}
            </span>
            <span className="tabular-nums">{formatBRL(bill.owed)}</span>
          </p>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Próximas faturas</h2>
        {forecast === null ? (
          <p className="text-sm text-muted-foreground">
            Defina o dia de fechamento e de vencimento em{" "}
            <Link href="/settings" className="underline">
              Contas e cartões
            </Link>{" "}
            para prever as faturas.
          </p>
        ) : (
          <>
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {forecast.slice(0, CYCLES).map(({ cycle, parts, total }, i) => (
                <li key={cycle.due} className="rounded-md border border-border px-3 py-2">
                  <p className="text-xs text-muted-foreground">
                    vence {formatIsoDate(cycle.due)}
                    {i === 0 && " · atual"}
                  </p>
                  <p className="tabular-nums">{formatBRL(total)}</p>
                  {total > 0 && <p className="text-xs text-muted-foreground tabular-nums">{partsNote(parts)}</p>}
                </li>
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">
              O que já está comprometido: compras na fatura atual, parcelas que faltam e recorrentes no cartão. Compras novas
              não entram.
            </p>
          </>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Parcelas ativas</h2>
        {own.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma compra parcelada em andamento.</p>
        ) : (
          <>
            <p className="text-sm text-soft">
              {own.length} {own.length === 1 ? "compra" : "compras"} · comprometido nos próximos meses{" "}
              <span className="tabular-nums">{formatBRL(remaining)}</span>
              {lastDate && <> · a última termina em {monthOf(lastDate)}</>}
            </p>
            <ul className="divide-y divide-divider border-y border-border text-sm">
              {own.map((p) => (
                <PlanRow key={p.key} plan={p} categoryColor={p.categoryId ? (colorOf.get(p.categoryId) ?? null) : null} />
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Calculado das parcelas já importadas: as que faltam são previstas no valor da última.
            </p>
          </>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Faturas</h2>
        <p className="text-sm text-muted-foreground">
          Vincule o pagamento feito pela conta corrente a cada fatura: ele passa a contar como transferência, e o gasto
          fica só nas compras.
        </p>
        {bills.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma fatura ainda. Importe uma em{" "}
            <Link href="/settings/data" className="underline">
              Importar
            </Link>
            .
          </p>
        ) : (
          <ul className="space-y-4">
            {bills.map((bill) => (
              <BillCard key={bill.id} bill={bill} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
