import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ColorDot } from "@/components/color-dot";
import { CategoryDialog } from "@/features/categories/components/category-form";
import { listCategories, type CategoryListItem } from "@/features/categories/queries";
import { requireSession } from "@/lib/session";

export default function CategoriesPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Categorias" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <CategoryCard />
      </Suspense>
    </div>
  );
}

function topLevel(categories: CategoryListItem[]) {
  return categories.filter((c) => !c.parentId).map(({ id, name }) => ({ id, name }));
}

/** Each top-level category followed by its subcategories, split into two columns without breaking a group. */
function columns(categories: CategoryListItem[]): [CategoryListItem[], CategoryListItem[]] {
  const groups: CategoryListItem[][] = [];
  for (const c of categories) {
    const last = groups.at(-1);
    if (c.parentId && last) last.push(c);
    else groups.push([c]);
  }
  const half = Math.ceil(categories.length / 2);
  const left: CategoryListItem[] = [];
  const right: CategoryListItem[] = [];
  for (const group of groups) (left.length < half ? left : right).push(...group);
  return [left, right];
}

async function CategoryCard() {
  await requireSession();
  const categories = await listCategories();
  const parents = topLevel(categories);
  const withChildren = new Set(categories.flatMap((c) => (c.parentId ? [c.parentId] : [])));

  return (
    <section aria-label="Categorias" className="card">
      <h2 className="flex items-center justify-between gap-3 text-[13px] font-medium text-soft">
        {categories.length} categorias
        <CategoryDialog
          parents={parents}
          trigger={
            <button type="button" className="btn-secondary px-2.5 py-1 text-xs">
              + Nova categoria
            </button>
          }
        />
      </h2>
      {categories.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhuma categoria.</p>
      ) : (
        <div className="mt-2 grid gap-x-7 md:grid-cols-2">
          {columns(categories).map((column, i) => (
            <ul key={i} className="divide-y divide-divider">
              {column.map((category) => {
                const hasChildren = withChildren.has(category.id);
                return (
                  <li key={category.id}>
                    <CategoryDialog
                      category={category}
                      // A category with subcategories can't go inside another one.
                      parents={hasChildren ? [] : parents.filter((p) => p.id !== category.id)}
                      hasChildren={hasChildren}
                      trigger={<CategoryButton category={category} />}
                    />
                  </li>
                );
              })}
            </ul>
          ))}
        </div>
      )}
    </section>
  );
}

function CategoryButton({ category }: { category: CategoryListItem }) {
  const sub = Boolean(category.parentId);
  return (
    <button
      type="button"
      className={`flex w-full items-center gap-3 rounded-md py-2.5 text-left text-sm hover:bg-muted/60 ${sub ? "pl-6" : "pl-1"} pr-1`}
    >
      <ColorDot color={category.color} className={sub ? "size-1.5" : "size-2"} />
      <span className="min-w-0 flex-1">
        <span className={sub ? "" : "font-medium"}>{category.name}</span>
        {category.ruleCount > 0 && (
          <span className="ml-2 rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground">
            {category.ruleCount} {category.ruleCount === 1 ? "regra" : "regras"}
          </span>
        )}
        {category.fixedNames.length > 0 && (
          <span className="block truncate text-xs text-muted-foreground">Recorrentes: {category.fixedNames.join(", ")}</span>
        )}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums" title="Transações">
        {category.transactionCount}
      </span>
    </button>
  );
}
