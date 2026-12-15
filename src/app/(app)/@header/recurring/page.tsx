import { HeaderActions } from "@/components/header-actions";
import { Suspense } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { NewRecurring } from "@/features/recurring/components/new-recurring";
import { listRecentLooseOutflows } from "@/features/recurring/queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import { requireSession } from "@/lib/session";
import { Skeleton } from "@/components/ui/skeleton";

export default function RecurringHeader() {
  return (
    <HeaderActions>
      <Suspense fallback={<Skeleton aria-hidden className="size-8 rounded-lg" />}>
        <RecurringActions />
      </Suspense>
    </HeaderActions>
  );
}

async function RecurringActions() {
  await requireSession();
  const [outflows, accounts, categories] = await Promise.all([listRecentLooseOutflows(), listAccounts(), listCategoryOptions()]);
  return <NewRecurring outflows={outflows} accounts={accounts.map(({ id, name }) => ({ id, name }))} categories={categories} />;
}
