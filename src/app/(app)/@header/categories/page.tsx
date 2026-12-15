import { HeaderActions } from "@/components/header-actions";
import { Suspense } from "react";
import { RebalanceButton } from "@/features/budget/components/rebalance-dialog";
import { getCategoryMonth, listCategoryGroups } from "@/features/budget/queries";
import { suggestRebalance } from "@/features/budget/rebalance";
import { NewMenu } from "@/features/categories/components/new-menu";
import { currentYearMonth, isValidYearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Skeleton } from "@/components/ui/skeleton";

export default function CategoriesHeader({ searchParams }: PageProps<"/categories">) {
  return (
    <HeaderActions>
      <Suspense fallback={<Skeleton aria-hidden className="size-8 rounded-lg" />}>
        <CategoriesActions searchParams={searchParams} />
      </Suspense>
    </HeaderActions>
  );
}

async function CategoriesActions({ searchParams }: Pick<PageProps<"/categories">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const current = currentYearMonth();
  const month = typeof m === "string" && isValidYearMonth(m) ? m : current;
  const [groups, data] = await Promise.all([listCategoryGroups(), getCategoryMonth(month)]);
  const lines = suggestRebalance([...data.groups.flatMap((g) => g.categories), ...data.ungrouped]);
  return (
    <div className="flex items-center gap-2">
      <RebalanceButton key={month} month={month} lines={lines} fromNow={month === current} />
      <NewMenu groups={groups.map(({ id, name }) => ({ id, name }))} />
    </div>
  );
}
