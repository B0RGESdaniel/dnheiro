import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { listGoalOptions } from "@/features/goals/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { FilterBar, PeriodPicker } from "@/features/transactions/components/filter-bar";
import { TransactionTable } from "@/features/transactions/components/transaction-table";
import type { PanelOptions } from "@/features/transactions/components/transaction-panel";
import { filtersToSearch, OPEN_BILL, PAGE_SIZE, parseFilters, type TransactionFilters } from "@/features/transactions/filters";
import { listCategoryOptions, listTransactions, sumTransactions } from "@/features/transactions/queries";
import { currentYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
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
  const openCard = filters.billId === OPEN_BILL ? accounts.find((a) => a.id === filters.accountId) : undefined;
  const options: PanelOptions = { categories, projects, goals, accounts: accountOptions };

  return (
    <div className="space-y-4">
      {!filters.billId && (
        <div className="flex justify-end">
          <PeriodPicker filters={filters} current={currentYearMonth()} />
        </div>
      )}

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
          recurring={recurring.map(({ id, name }) => ({ id, name }))}
        />
      )}

      <AllList filters={filters} options={options} />
    </div>
  );
}

type ListProps = { filters: TransactionFilters; options: PanelOptions };

async function AllList({ filters, options }: ListProps) {
  const [rows, totals] = await Promise.all([listTransactions(filters), sumTransactions(filters)]);
  const lastPage = Math.max(1, Math.ceil(totals.count / PAGE_SIZE));

  return (
    <>
      <section aria-label="Resumo" className="card grid grid-cols-3 px-4 py-3 tabular-nums sm:grid-cols-[1fr_1fr_1fr_auto] sm:px-5 sm:py-4">
        <Figure label="Gasto" value={-totals.expense} />
        <Figure label="Recebido" value={totals.income} className={totals.income > 0 ? "text-positive" : ""} />
        <Figure label="Líquido" value={totals.income + totals.expense} signed />
        <p className="hidden self-end text-right text-xs text-muted-foreground sm:block">
          {totals.count} {totals.count === 1 ? "transação" : "transações"}
          <br />
          sem transferências
        </p>
      </section>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma transação encontrada.</p>
      ) : (
        <TransactionTable key={`table${filtersToSearch(filters)}`} rows={rows} total={totals.count} search={filtersToSearch(filters, { page: 1 })} {...options} />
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

function Figure({ label, value, className = "", signed = false }: { label: string; value: number; className?: string; signed?: boolean }) {
  return (
    <div className="border-divider pl-3 first:pl-0 sm:pl-5 not-first:border-l">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-base font-medium sm:text-[22px] ${className}`}>
        {signed && value > 0 ? "+" : ""}
        {formatBRL(value)}
      </p>
    </div>
  );
}
