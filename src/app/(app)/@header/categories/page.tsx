import { Suspense } from "react";
import { listCategoryGroups } from "@/features/budget/queries";
import { NewMenu } from "@/features/categories/components/new-menu";
import { requireSession } from "@/lib/session";
import { Skeleton } from "@/components/ui/skeleton";

export default function CategoriesHeader() {
  return (
    <Suspense fallback={<Skeleton aria-hidden className="size-8 rounded-lg" />}>
      <CategoriesActions />
    </Suspense>
  );
}

async function CategoriesActions() {
  await requireSession();
  const groups = await listCategoryGroups();
  return <NewMenu groups={groups.map(({ id, name }) => ({ id, name }))} />;
}
