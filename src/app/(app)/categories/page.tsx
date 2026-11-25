import { Suspense } from "react";
import { CategoryDialog } from "@/features/categories/components/category-form";
import { CategoryRow } from "@/features/categories/components/category-row";
import { listCategories } from "@/features/categories/queries";
import { ApplyRulesButton } from "@/features/rules/components/apply-rules-button";
import { RuleDialog } from "@/features/rules/components/rule-form";
import { RuleRow } from "@/features/rules/components/rule-row";
import { listRules } from "@/features/rules/queries";
import { requireSession } from "@/lib/session";

const loading = <p className="text-sm text-zinc-500">Carregando…</p>;

export default function CategoriesPage() {
  return (
    <div className="space-y-12">
      <section className="space-y-4">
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
        <Suspense fallback={loading}>
          <CategoryList />
        </Suspense>
      </section>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold">Regras</h2>
          <p className="text-sm text-zinc-500">
            Avaliadas de cima para baixo: a de maior prioridade vence; no empate, a mais antiga. Comparam com a
            descrição normalizada (maiúsculas, sem acentos, sem &quot;PARC 3/10&quot;).
          </p>
        </div>
        <Suspense fallback={loading}>
          <RuleSection />
        </Suspense>
      </section>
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

async function RuleSection() {
  await requireSession();
  const [rules, categories] = await Promise.all([listRules(), listCategories()]);
  const options = categories.map(({ id, name }) => ({ id, name }));

  return (
    <div className="space-y-6">
      {rules.length === 0 ? (
        <p className="text-sm text-zinc-500">Nenhuma regra ainda.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
          {rules.map((rule) => (
            <RuleRow key={rule.id} rule={rule} categories={options} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <RuleDialog
          categories={options}
          trigger={
            <button type="button" className="btn-primary">
              Nova regra
            </button>
          }
        />
        <ApplyRulesButton />
      </div>
    </div>
  );
}
