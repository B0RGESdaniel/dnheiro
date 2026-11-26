import { Suspense } from "react";
import { CategoryDialog } from "@/features/categories/components/category-form";
import { CategoryRow } from "@/features/categories/components/category-row";
import { listCategories } from "@/features/categories/queries";
import { requireSession } from "@/lib/session";

export default function CategoriesPage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-2xl font-semibold">Categorias</h1>
        <CategoryDialog
          trigger={
            <button type="button" className="btn-primary">
              Nova categoria
            </button>
          }
        />
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
        <CategoryList />
      </Suspense>
    </div>
  );
}

async function CategoryList() {
  await requireSession();
  const categories = await listCategories();
  if (categories.length === 0) return <p className="text-sm text-zinc-500">Nenhuma categoria.</p>;
  return (
    <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
      {categories.map((category) => (
        <CategoryRow key={category.id} category={category} />
      ))}
    </ul>
  );
}
