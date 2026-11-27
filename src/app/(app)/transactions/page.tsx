import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listAccounts } from "@/features/accounts/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { FilterBar } from "@/features/transactions/components/filter-bar";
import { TransactionTable } from "@/features/transactions/components/transaction-table";
import { filtersToSearch, OPEN_BILL, PAGE_SIZE, parseFilters } from "@/features/transactions/filters";
import { listCategoryOptions, listTransactions, sumTransactions } from "@/features/transactions/queries";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  return (
    <div className="space-y-6">
      <PageHeader title="Transações" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <TransactionsView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function TransactionsView({ searchParams }: Pick<PageProps<"/transactions">, "searchParams">) {
  await requireSession();
  const filters = parseFilters(await searchParams);
  const [accounts, categories, projects, rows, totals] = await Promise.all([
    listAccounts(),
    listCategoryOptions(),
    listProjectOptions(),
    listTransactions(filters),
    sumTransactions(filters),
  ]);
  const categoryOptions = categories.map(({ id, name }) => ({ id, name }));
  const lastPage = Math.max(1, Math.ceil(totals.count / PAGE_SIZE));
  const openCard = filters.billId === OPEN_BILL ? accounts.find((a) => a.id === filters.accountId) : undefined;

  return (
    <>
      {filters.billId ? (
        <p className="flex flex-wrap items-center gap-3 rounded-md bg-sunken px-3 py-2 text-sm">
          {filters.billId === OPEN_BILL
            ? `Mostrando a fatura atual${openCard ? ` do ${openCard.name}` : ""}: compras ainda não faturadas.`
            : "Mostrando os lançamentos de uma fatura, de todos os meses."}
          <Link href="/transactions" className="underline">
            Ver todas as transações
          </Link>
        </p>
      ) : (
        <FilterBar
          // Uncontrolled inputs: remount so defaultValue follows the URL when the page is reused.
          key={`filters${filtersToSearch(filters, { page: 1 })}`}
          filters={filters}
          accounts={accounts.map(({ id, name }) => ({ id, name }))}
          categories={categoryOptions}
          projects={projects.map(({ id, name }) => ({ id, name }))}
        />
      )}

      <p className="text-sm text-soft tabular-nums">
        {totals.count} {totals.count === 1 ? "transação" : "transações"} · entradas{" "}
        <span className="text-positive">{formatBRL(totals.income)}</span> · saídas {formatBRL(totals.expense)} · saldo{" "}
        <span className="font-semibold">{formatBRL(totals.income + totals.expense)}</span>
        <span className="text-xs text-muted-foreground"> (sem transferências)</span>
      </p>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma transação encontrada.</p>
      ) : (
        <TransactionTable
          key={`table${filtersToSearch(filters)}`}
          rows={rows}
          categories={categories}
          projects={projects}
          accounts={accounts.map(({ id, name }) => ({ id, name }))}
          total={totals.count}
          search={filtersToSearch(filters, { page: 1 })}
        />
      )}

      {lastPage > 1 && (
        <nav className="flex items-center gap-3 text-sm">
          {filters.page > 1 && (
            <Link href={`/transactions${filtersToSearch(filters, { page: filters.page - 1 })}`} className="btn-secondary">
              Anterior
            </Link>
          )}
          <span className="text-muted-foreground">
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
