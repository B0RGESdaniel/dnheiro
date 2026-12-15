import { HeaderActions } from "@/components/header-actions";
import { Suspense } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { FilterBar } from "@/features/transactions/components/filter-bar";
import { parseFilters } from "@/features/transactions/filters";
import { listCategoryOptions } from "@/features/transactions/queries";
import { currentYearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Skeleton } from "@/components/ui/skeleton";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function TransactionsHeader({ searchParams }: Props) {
  // A placeholder the size of the search and the filter button, so the bar doesn't jump.
  return (
    <HeaderActions>
      <Suspense fallback={<Skeleton aria-hidden className="h-8 w-56 rounded-lg sm:w-96" />}>
        <TransactionsFilters searchParams={searchParams} />
      </Suspense>
    </HeaderActions>
  );
}

async function TransactionsFilters({ searchParams }: Props) {
  await requireSession();
  const filters = parseFilters(await searchParams);
  // A bill shows its purchases of every month: period and filters don't apply.
  if (filters.billId) return null;
  const [accounts, categories, projects, recurring] = await Promise.all([listAccounts(), listCategoryOptions(), listProjectOptions(), listRecurringExpenses()]);

  return (
    <FilterBar
      filters={filters}
      current={currentYearMonth()}
      accounts={accounts.map(({ id, name, color }) => ({ id, name, color }))}
      categories={categories}
      projects={projects}
      recurring={recurring.map(({ id, name }) => ({ id, name }))}
    />
  );
}
