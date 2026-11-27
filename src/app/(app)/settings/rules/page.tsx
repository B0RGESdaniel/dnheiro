import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listCategories } from "@/features/categories/queries";
import { labeledTree } from "@/features/categories/tree";
import { ApplyRulesButton } from "@/features/rules/components/apply-rules-button";
import { RuleDialog } from "@/features/rules/components/rule-form";
import { RuleRow } from "@/features/rules/components/rule-row";
import { listRules } from "@/features/rules/queries";
import { requireSession } from "@/lib/session";

export default function RulesPage({ searchParams }: PageProps<"/settings/rules">) {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Regras"
        description={
          <>
            Avaliadas de cima para baixo: a de maior prioridade vence; no empate, a mais antiga. Comparam com a descrição
            normalizada (maiúsculas, sem acentos, sem &quot;PARC 3/10&quot;).
          </>
        }
      />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <RuleSection searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function RuleSection({ searchParams }: Pick<PageProps<"/settings/rules">, "searchParams">) {
  await requireSession();
  const { category } = await searchParams;
  const [rules, categories] = await Promise.all([listRules(), listCategories()]);
  const options = labeledTree(categories).map(({ id, name }) => ({ id, name }));
  // ?category=<id> narrows the list to the rules of one category (linked from the categories page).
  const filter = typeof category === "string" ? categories.find((c) => c.id === category) : undefined;
  const shown = filter ? rules.filter((r) => r.categoryId === filter.id) : rules;

  return (
    <div className="space-y-6">
      {filter && (
        <p className="flex items-center gap-2 text-sm">
          <span className="size-3 rounded-full" style={{ backgroundColor: filter.color }} />
          Regras de <strong>{filter.name}</strong> ·{" "}
          <Link href="/settings/rules" className="underline">
            ver todas
          </Link>
        </p>
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{filter ? "Nenhuma regra para esta categoria." : "Nenhuma regra ainda."}</p>
      ) : (
        <ul className="divide-y divide-divider border-y border-border">
          {shown.map((rule) => (
            <RuleRow key={rule.id} rule={rule} categories={options} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <RuleDialog
          categories={options}
          defaults={filter ? { categoryId: filter.id } : undefined}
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
