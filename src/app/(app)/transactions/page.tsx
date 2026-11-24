import Link from "next/link";
import { Suspense } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { FilterBar } from "@/features/transactions/components/filter-bar";
import { TransactionRow } from "@/features/transactions/components/transaction-row";
import { filtersToSearch, PAGE_SIZE, parseFilters } from "@/features/transactions/filters";
import { listCategoryOptions, listTransactions, sumTransactions } from "@/features/transactions/queries";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Transações</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
        <TransactionsView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function TransactionsView({ searchParams }: Pick<PageProps<"/transactions">, "searchParams">) {
  await requireSession();
  const filters = parseFilters(await searchParams);
  const [accounts, categories, rows, totals] = await Promise.all([
    listAccounts(),
    listCategoryOptions(),
    listTransactions(filters),
    sumTransactions(filters),
  ]);
  const categoryOptions = categories.map(({ id, name }) => ({ id, name }));
  const lastPage = Math.max(1, Math.ceil(totals.count / PAGE_SIZE));

  return (
    <>
      {filters.billId ? (
        <p className="flex flex-wrap items-center gap-3 rounded-md bg-zinc-50 px-3 py-2 text-sm">
          Mostrando os lançamentos de uma fatura, de todos os meses.
          <Link href="/transactions" className="underline">
            Ver todas as transações
          </Link>
        </p>
      ) : (
        <FilterBar
          filters={filters}
          accounts={accounts.map(({ id, name }) => ({ id, name }))}
          categories={categoryOptions}
        />
      )}

      <dl className="grid grid-cols-3 gap-3 text-sm sm:max-w-xl">
        <Total label="Entradas" value={totals.income} className="text-green-700" />
        <Total label="Saídas" value={totals.expense} />
        <Total label="Saldo" value={totals.income + totals.expense} className="font-semibold" />
      </dl>
      <p className="text-xs text-zinc-500">
        {totals.count} {totals.count === 1 ? "transação" : "transações"}. Transferências não entram nos totais.
      </p>

      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Nenhuma transação encontrada.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 text-left text-zinc-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Data</th>
                <th className="py-2 pr-3 font-medium">Descrição</th>
                <th className="py-2 pr-3 font-medium">Conta</th>
                <th className="w-48 py-2 pr-3 font-medium">Categoria</th>
                <th className="py-2 pr-3 text-right font-medium">Valor</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} categories={categoryOptions} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {lastPage > 1 && (
        <nav className="flex items-center gap-3 text-sm">
          {filters.page > 1 && (
            <Link href={`/transactions${filtersToSearch(filters, { page: filters.page - 1 })}`} className="btn-secondary">
              Anterior
            </Link>
          )}
          <span className="text-zinc-500">
            Página {filters.page} de {lastPage}
          </span>
          {filters.page < lastPage && (
            <Link href={`/transactions${filtersToSearch(filters, { page: filters.page + 1 })}`} className="btn-secondary">
              Próxima
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

function Total({ label, value, className = "" }: { label: string; value: number; className?: string }) {
  return (
    <div className="rounded-md border border-zinc-200 px-3 py-2">
      <dt className="text-zinc-500">{label}</dt>
      <dd className={`tabular-nums ${className}`}>{formatBRL(value)}</dd>
    </div>
  );
}
