import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { CategoryDialog } from "@/features/categories/components/category-form";
import { CategoryRow } from "@/features/categories/components/category-row";
import { listCategories, type CategoryListItem } from "@/features/categories/queries";
import { requireSession } from "@/lib/session";

export default function CategoriesPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Categorias"
        actions={
          <Suspense fallback={<NewCategoryButton disabled />}>
            <NewCategory />
          </Suspense>
        }
      />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <CategoryList />
      </Suspense>
    </div>
  );
}

function NewCategoryButton({ disabled }: { disabled?: boolean }) {
  return (
    <button type="button" className="btn-primary" disabled={disabled}>
      Nova categoria
    </button>
  );
}

function topLevel(categories: CategoryListItem[]) {
  return categories.filter((c) => !c.parentId).map(({ id, name }) => ({ id, name }));
}

async function NewCategory() {
  await requireSession();
  const categories = await listCategories();
  return <CategoryDialog parents={topLevel(categories)} trigger={<NewCategoryButton />} />;
}

async function CategoryList() {
  await requireSession();
  const categories = await listCategories();
  if (categories.length === 0) return <p className="text-sm text-muted-foreground">Nenhuma categoria.</p>;
  const parents = topLevel(categories);
  const withChildren = new Set(categories.flatMap((c) => (c.parentId ? [c.parentId] : [])));
  return (
    <ul className="divide-y divide-divider border-y border-border">
      {categories.map((category) => (
        <CategoryRow key={category.id} category={category} parents={parents} hasChildren={withChildren.has(category.id)} />
      ))}
    </ul>
  );
}
