import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ColorDot } from "@/components/color-dot";
import { listCategories } from "@/features/categories/queries";
import { labeledTree } from "@/features/categories/tree";
import { ApplyRulesButton } from "@/features/rules/components/apply-rules-button";
import { RuleDialog } from "@/features/rules/components/rule-form";
import { listRules, type RuleListItem } from "@/features/rules/queries";
import { MATCH_TYPE_LABELS, TRANSFER_OPTION } from "@/features/rules/schema";
import { requireSession } from "@/lib/session";

export default function RulesPage({ searchParams }: PageProps<"/settings/rules">) {
  return (
    <div className="space-y-4">
      <PageHeader title="Regras" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <RuleCard searchParams={searchParams} />
      </Suspense>
    </div>
  );
}


const chip = "rounded-full px-2.5 py-0.5 text-xs aria-[current=true]:bg-brand-soft aria-[current=true]:text-primary";

async function RuleCard({ searchParams }: Pick<PageProps<"/settings/rules">, "searchParams">) {
  await requireSession();
  const { category } = await searchParams;
  const [rules, categories] = await Promise.all([listRules(), listCategories()]);
  const options = labeledTree(categories).map(({ id, name }) => ({ id, name }));
  // ?category=<id> (or "transfer") narrows the list; the chips offer only what has rules.
  const filter = typeof category === "string" ? category : null;
  const shown = filter ? rules.filter((r) => (filter === TRANSFER_OPTION ? r.action === "transfer" : r.categoryId === filter)) : rules;
  const used = new Set(rules.map((r) => r.categoryId));
  const chips = [
    ...(rules.some((r) => r.action === "transfer") ? [{ id: TRANSFER_OPTION, name: "⇄ Transferência" }] : []),
    ...categories.filter((c) => used.has(c.id)).map(({ id, name }) => ({ id, name })),
  ];

  return (
    <section aria-label="Regras" className="card">
      <h2 className="flex flex-wrap items-center justify-between gap-3 text-[13px] font-medium text-soft">
        {rules.length} {rules.length === 1 ? "regra" : "regras"}
        <span className="flex flex-wrap items-center gap-2">
          <ApplyRulesButton compact />
          <RuleDialog
            categories={options}
            defaults={filter && filter !== TRANSFER_OPTION ? { categoryId: filter } : undefined}
            trigger={
              <button type="button" className="btn-primary px-2.5 py-1 text-xs">
                + Nova regra
              </button>
            }
          />
        </span>
      </h2>
      <p className="mt-1.5 max-w-prose text-[13px] text-muted-foreground">
        De cima para baixo: a de maior prioridade vence; no empate, a mais antiga. Comparam com a descrição normalizada
        (maiúsculas, sem acento, sem &quot;PARC 3/10&quot;).
      </p>

      {chips.length > 1 && (
        <nav aria-label="Filtrar por categoria" className="mt-3 flex flex-wrap gap-1.5">
          <Link href="/settings/rules" aria-current={filter === null} className={`${chip} bg-muted text-muted-foreground`}>
            Todas
          </Link>
          {chips.map((c) => (
            <Link
              key={c.id}
              href={`/settings/rules?category=${c.id}`}
              aria-current={filter === c.id}
              className={`${chip} bg-muted text-muted-foreground`}
            >
              {c.name}
            </Link>
          ))}
        </nav>
      )}

      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{filter ? "Nenhuma regra para esta categoria." : "Nenhuma regra ainda."}</p>
      ) : (
        <>
          <div className="mt-3 hidden grid-cols-[4.5rem_1fr_13rem_5rem_4rem] gap-3 px-1 pb-1.5 text-xs text-muted-foreground sm:grid">
            <span>Tipo</span>
            <span>Padrão</span>
            <span>Faz</span>
            <span className="text-right">Prioridade</span>
          </div>
          <ul className="divide-y divide-divider border-t border-divider sm:border-t-0">
            {shown.map((rule) => (
              <li key={rule.id}>
                <RuleDialog rule={rule} categories={options} trigger={<RuleButton rule={rule} />} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The whole row opens the editor; on phones it stacks as pattern over action. */
function RuleButton({ rule }: { rule: RuleListItem }) {
  return (
    <button
      type="button"
      className="grid w-full gap-1 rounded-md px-1 py-2.5 text-left text-sm hover:bg-muted/60 sm:grid-cols-[4.5rem_1fr_13rem_5rem_4rem] sm:items-center sm:gap-3"
    >
      <span className="hidden text-muted-foreground sm:block">{MATCH_TYPE_LABELS[rule.matchType]}</span>
      <span className="min-w-0">
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs [overflow-wrap:anywhere]">{rule.pattern}</code>
      </span>
      {rule.action === "transfer" ? (
        <span className="text-muted-foreground">⇄ Transferência</span>
      ) : (
        <span className="flex min-w-0 items-center gap-1.5">
          <ColorDot color={rule.categoryColor ?? undefined} className="size-2" />
          <span className="truncate">{rule.categoryName}</span>
        </span>
      )}
      <span className="hidden text-right text-muted-foreground tabular-nums sm:block">{rule.priority}</span>
      <span className="hidden text-right text-xs text-primary sm:block">Editar</span>
    </button>
  );
}

