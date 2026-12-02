import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { MonthNav } from "@/components/page-header";
import { listAccounts } from "@/features/accounts/queries";
import { listGoalOptions } from "@/features/goals/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { FilterBar } from "@/features/transactions/components/filter-bar";
import { TransactionTable } from "@/features/transactions/components/transaction-table";
import { filtersToSearch, OPEN_BILL, PAGE_SIZE, parseFilters, type TransactionFilters } from "@/features/transactions/filters";
import { listCategoryOptions, listTransactions, sumTransactions } from "@/features/transactions/queries";
import { formatYearMonth, shiftYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <TransactionsView searchParams={searchParams} />
    </Suspense>
  );
}

const href = (filters: TransactionFilters, overrides: Partial<TransactionFilters> = {}) => `/transactions${filtersToSearch(filters, { page: 1, ...overrides })}`;

async function TransactionsView({ searchParams }: Pick<PageProps<"/transactions">, "searchParams">) {
  await requireSession();
  const params = await searchParams;
  // The old "A revisar" tab: transactions to review live in the Inbox now.
  if (params.review === "1") redirect("/inbox");
  const filters = parseFilters(params);
  const [accounts, categories, projects, goals, rows, totals] = await Promise.all([
    listAccounts(),
    listCategoryOptions(),
    listProjectOptions(),
    listGoalOptions(),
    listTransactions(filters),
    sumTransactions(filters),
  ]);
  const lastPage = Math.max(1, Math.ceil(totals.count / PAGE_SIZE));
  const openCard = filters.billId === OPEN_BILL ? accounts.find((a) => a.id === filters.accountId) : undefined;
  const accountOptions = accounts.map(({ id, name }) => ({ id, name }));

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">Transações</h1>
        {filters.month && !filters.billId && (
          <span className="ml-auto">
            <MonthNav prev={href(filters, { month: shiftYearMonth(filters.month, -1) })} next={href(filters, { month: shiftYearMonth(filters.month, 1) })} as="p" className="text-base sm:min-w-40">
              {formatYearMonth(filters.month)}
            </MonthNav>
          </span>
        )}
      </header>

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
          accounts={accountOptions}
          categories={categories.map(({ id, name }) => ({ id, name }))}
          projects={projects.map(({ id, name }) => ({ id, name }))}
        />
      )}

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground tabular-nums">
        <span>
          {totals.count} {totals.count === 1 ? "transação" : "transações"}
        </span>
        <span>
          entradas <b className="font-medium text-positive">{formatBRL(totals.income)}</b>
        </span>
        <span>
          saídas <b className="font-medium text-foreground">{formatBRL(totals.expense)}</b>
        </span>
        <span>
          saldo <b className="font-medium text-foreground">{formatBRL(totals.income + totals.expense)}</b>
        </span>
        <span className="text-muted-foreground">sem transferências</span>
      </p>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma transação encontrada.</p>
      ) : (
        <TransactionTable
          key={`table${filtersToSearch(filters)}`}
          rows={rows}
          categories={categories}
          projects={projects}
          goals={goals}
          accounts={accountOptions}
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
    </div>
  );
}
