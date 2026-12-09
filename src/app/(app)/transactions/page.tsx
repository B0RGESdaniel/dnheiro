import { EmptyState } from "@/components/empty-state";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingWithPanel, PanelEmpty, PanelFrame } from "@/components/detail-panel";
import { listAccounts } from "@/features/accounts/queries";
import { listGoalOptions } from "@/features/goals/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { ActiveFilters } from "@/features/transactions/components/active-filters";
import type { FilterOptions } from "@/features/transactions/components/filter-bar";
import { TransactionTable } from "@/features/transactions/components/transaction-table";
import type { PanelOptions } from "@/features/transactions/components/transaction-panel";
import { filtersToSearch, hasActiveFilters, OPEN_BILL, PAGE_SIZE, parseFilters, type TransactionFilters } from "@/features/transactions/filters";
import { listCategoryOptions, listTransactions, sumTransactions } from "@/features/transactions/queries";
import { currentYearMonth, type YearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Button } from "@/components/ui/button";

export default function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  return (
    <Suspense fallback={<LoadingWithPanel summary={false} />}>
      <TransactionsView searchParams={searchParams} />
    </Suspense>
  );
}

async function TransactionsView({ searchParams }: Pick<PageProps<"/transactions">, "searchParams">) {
  await requireSession();
  const params = await searchParams;
  // The old Revisão tab: review lives on Início now.
  if (params.tab === "review" || params.review === "1") redirect("/");
  const filters = parseFilters(params);
  const [accounts, categories, projects, goals, recurring] = await Promise.all([
    listAccounts(),
    listCategoryOptions(),
    listProjectOptions(),
    listGoalOptions(),
    listRecurringExpenses(),
  ]);
  const accountOptions = accounts.map(({ id, name }) => ({ id, name }));
  const openCard = filters.billId === OPEN_BILL ? accounts.find((a) => a.id === filters.accountIds[0]) : undefined;
  const options: PanelOptions = { categories, projects, goals, accounts: accountOptions };
  const filterOptions: FilterOptions = {
    accounts: accounts.map(({ id, name, color }) => ({ id, name, color })),
    categories,
    projects,
    recurring: recurring.map(({ id, name }) => ({ id, name })),
  };

  return (
    <div className="space-y-4">
      {/* Search and filters live in the top bar (@header slot); a bill shows its purchases of every month instead. */}
      {filters.billId && (
        <p className="flex flex-wrap items-center gap-3 rounded-md bg-sunken px-3 py-2 text-sm">
          {filters.billId === OPEN_BILL
            ? `Mostrando a fatura atual${openCard ? ` do ${openCard.name}` : ""}: compras ainda não faturadas.`
            : "Mostrando os lançamentos de uma fatura, de todos os meses."}
          <Link href="/transactions" className="underline">
            Ver todas as transações
          </Link>
        </p>
      )}

      <AllList filters={filters} options={options} filterOptions={filterOptions} current={currentYearMonth()} />
    </div>
  );
}

type ListProps = { filters: TransactionFilters; options: PanelOptions; filterOptions: FilterOptions; current: YearMonth };

async function AllList({ filters, options, filterOptions, current }: ListProps) {
  const [rows, totals] = await Promise.all([listTransactions(filters), sumTransactions(filters)]);
  const lastPage = Math.max(1, Math.ceil(totals.count / PAGE_SIZE));

  // A bill has its own note above; otherwise anything narrowing the month gets its chips and totals.
  const narrowed = !filters.billId && (hasActiveFilters(filters) || filters.month !== current);

  return (
    <>
      {narrowed && <ActiveFilters filters={filters} current={current} totals={totals} {...filterOptions} />}
      {rows.length === 0 ? (
        <>
          <EmptyState>Nenhuma transação encontrada.</EmptyState>
          {/* The panel column stays even when no row matches. */}
          <PanelFrame open={false} label="Detalhe da transação">
            <PanelEmpty hint="Clique numa transação para mudar a categoria, a tag, o recorrente ou dividir." />
          </PanelFrame>
        </>
      ) : (
        <TransactionTable key={`table${filtersToSearch(filters)}`} rows={rows} total={totals.count} search={filtersToSearch(filters, { page: 1 })} {...options} />
      )}

      {lastPage > 1 && (
        <nav className="flex items-center gap-3 text-sm">
          {filters.page > 1 && (
            <Button variant="outline" asChild>
              <Link href={`/transactions${filtersToSearch(filters, { page: filters.page - 1 })}`}>Anterior</Link>
            </Button>
          )}
          <span className="text-muted-foreground">
            Página {filters.page} de {lastPage}
          </span>
          {filters.page < lastPage && (
            <Button variant="outline" asChild>
              <Link href={`/transactions${filtersToSearch(filters, { page: filters.page + 1 })}`}>Próxima</Link>
            </Button>
          )}
        </nav>
      )}
    </>
  );
}
