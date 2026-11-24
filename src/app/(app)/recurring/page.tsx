import Link from "next/link";
import { Suspense } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { RecurringCard } from "@/features/recurring/components/recurring-card";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { currentStatus, periodOf } from "@/features/recurring/schedule";
import { listCategoryOptions } from "@/features/transactions/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function RecurringPage() {
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Despesas fixas</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
        <RecurringView />
      </Suspense>
    </div>
  );
}

async function RecurringView() {
  await requireSession();
  const [items, accounts, categories] = await Promise.all([listRecurringExpenses(), listAccounts(), listCategoryOptions()]);
  const today = todayInSaoPaulo();
  const withStatus = items.map((item) => {
    const period = periodOf(item.cadence, today);
    const paid = item.occurrences.find((o) => o.period === period);
    return { item, status: currentStatus(item, today, paid ? { date: paid.date, amount: paid.amount } : null) };
  });

  const active = withStatus.filter(({ status }) => status.kind !== "ended");
  const monthly = active.filter(({ item }) => item.cadence === "monthly");
  const yearly = active.filter(({ item }) => item.cadence === "yearly");
  const monthlyTotal = monthly.reduce((s, { item }) => s + item.expectedAmount, 0);
  const remaining = monthly.filter(({ status }) => status.kind !== "paid").reduce((s, { item }) => s + item.expectedAmount, 0);
  const late = monthly.filter(({ status }) => status.kind === "late").length;
  const options = {
    accounts: accounts.map(({ id, name }) => ({ id, name })),
    categories: categories.map(({ id, name }) => ({ id, name })),
  };

  if (items.length === 0) {
    return (
      <p className="max-w-prose text-sm text-zinc-600">
        Nenhuma despesa fixa ainda. Em{" "}
        <Link href="/transactions" className="underline">
          Transações
        </Link>
        , selecione algumas ocorrências de uma conta ou assinatura (por exemplo, os últimos meses da Netflix) e clique
        em <strong>Tornar fixa</strong>. O resto do histórico é reconhecido automaticamente.
      </p>
    );
  }

  return (
    <>
      <section aria-label="Resumo">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Tile label="Fixos por mês" value={formatBRL(monthlyTotal)} detail={`${monthly.length} despesas`} />
          <Tile
            label="Ainda vai sair este mês"
            value={formatBRL(remaining)}
            detail={late > 0 ? `${late} não apareceram no dia` : undefined}
          />
          <Tile
            label="Anuais"
            value={formatBRL(yearly.reduce((s, { item }) => s + item.expectedAmount, 0))}
            detail={yearly.length > 0 ? `${yearly.length} por ano, fora do total mensal` : "nenhuma"}
          />
        </dl>
      </section>

      {[
        { title: "Mensais", list: withStatus.filter(({ item }) => item.cadence === "monthly") },
        { title: "Anuais", list: withStatus.filter(({ item }) => item.cadence === "yearly") },
      ]
        .filter((section) => section.list.length > 0)
        .map((section) => (
          <section key={section.title} className="space-y-1">
            <h2 className="text-lg font-semibold">{section.title}</h2>
            <ul className="divide-y divide-zinc-100 border-y border-zinc-200">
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
    <div className="rounded-lg border border-zinc-200 px-4 py-3">
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="text-2xl tabular-nums">{value}</dd>
      {detail && <dd className="text-xs text-zinc-500">{detail}</dd>}
    </div>
  );
}
