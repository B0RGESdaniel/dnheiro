import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listAccounts } from "@/features/accounts/queries";
import { RecurringCard } from "@/features/recurring/components/recurring-card";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { summarizeRecurring } from "@/features/recurring/summary";
import { listCategoryOptions } from "@/features/transactions/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function RecurringPage() {
  return (
    <div className="space-y-8">
      <PageHeader title="Recorrentes" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <RecurringView />
      </Suspense>
    </div>
  );
}

async function RecurringView() {
  await requireSession();
  const [items, accounts, categories] = await Promise.all([listRecurringExpenses(), listAccounts(), listCategoryOptions()]);
  const overview = summarizeRecurring(items, todayInSaoPaulo());
  const withStatus = overview.items;
  const options = {
    accounts: accounts.map(({ id, name }) => ({ id, name })),
    categories: categories.map(({ id, name }) => ({ id, name })),
  };

  if (items.length === 0) {
    return (
      <p className="max-w-prose text-sm text-soft">
        Nenhum recorrente ainda. Em{" "}
        <Link href="/transactions" className="underline">
          Transações
        </Link>
        , selecione algumas ocorrências de uma conta, assinatura ou do salário (por exemplo, os últimos meses da
        Netflix) e clique em <strong>Tornar recorrente</strong>. O resto do histórico é reconhecido automaticamente.
      </p>
    );
  }

  return (
    <>
      <section aria-label="Resumo">
        <dl className={`grid gap-3 ${overview.incomeMonthlyCount > 0 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
          {overview.incomeMonthlyCount > 0 && (
            <Tile
              label="Entradas recorrentes por mês"
              value={formatBRL(overview.incomeMonthlyTotal)}
              detail={overview.incomeStillDue > 0 ? `${formatBRL(overview.incomeStillDue)} ainda vão entrar este mês` : "tudo recebido"}
            />
          )}
          <Tile label="Saídas recorrentes por mês" value={formatBRL(overview.monthlyTotal)} detail={`${overview.monthlyCount} despesas`} />
          <Tile
            label="Ainda vai sair este mês"
            value={formatBRL(overview.stillDue)}
            detail={overview.lateCount > 0 ? `${overview.lateCount} não apareceram no dia` : undefined}
          />
          <Tile
            label="Anuais"
            value={formatBRL(overview.yearlyTotal)}
            detail={overview.yearlyCount > 0 ? `${overview.yearlyCount} por ano, fora do total mensal` : "nenhuma"}
          />
        </dl>
      </section>

      {[
        { title: "Entradas", list: withStatus.filter(({ item }) => item.direction === "in") },
        { title: "Mensais", list: withStatus.filter(({ item }) => item.direction === "out" && item.cadence === "monthly") },
        { title: "Anuais", list: withStatus.filter(({ item }) => item.direction === "out" && item.cadence === "yearly") },
      ]
        .filter((section) => section.list.length > 0)
        .map((section) => (
          <section key={section.title} className="space-y-1">
            <h2 className="text-lg font-semibold">{section.title}</h2>
            <ul className="divide-y divide-divider border-y border-border">
              {section.list
                .sort((a, b) => Number(!!a.item.endedAt) - Number(!!b.item.endedAt))
                .map(({ item, status }) => (
                  <RecurringCard key={item.id} item={item} status={status} {...options} />
                ))}
            </ul>
          </section>
        ))}
    </>
  );
}

function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-lg border border-border px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl tabular-nums">{value}</dd>
      {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}
