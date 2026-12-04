import { Suspense } from "react";
import { listCategoryGroups } from "@/features/budget/queries";
import { NewMenu } from "@/features/categories/components/new-menu";
import { requireSession } from "@/lib/session";

export default function CategoriesHeader() {
  return (
    <Suspense fallback={<div aria-hidden className="size-8 rounded-lg bg-muted" />}>
      <CategoriesActions />
    </Suspense>
  );
}

async function CategoriesActions() {
  await requireSession();
  const groups = await listCategoryGroups();
  return <NewMenu groups={groups.map(({ id, name }) => ({ id, name }))} />;
}
