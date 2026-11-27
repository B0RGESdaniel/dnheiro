"use client";

import Link from "next/link";
import { METHOD_LABELS } from "@/features/forecast/forecast";
import { deleteCategory } from "../actions";
import type { CategoryListItem } from "../queries";
import { CategoryDialog } from "./category-form";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const SHOWN = 4;

/** "Netflix, Spotify, iCloud+ +2". */
function shortList(items: string[]): string {
  const rest = items.length - SHOWN;
  return items.slice(0, SHOWN).join(", ") + (rest > 0 ? ` +${rest}` : "");
}

type Option = { id: string; name: string };

export function CategoryRow({
  category,
  parents,
  hasChildren,
}: {
  category: CategoryListItem;
  /** Top-level categories it can be moved into. */
  parents: Option[];
  hasChildren: boolean;
}) {
  const usage = plural(category.transactionCount, "transação", "transações");
  const projection = category.projection === "avg3" || category.parentId ? null : METHOD_LABELS[category.projection];

  function confirmDelete(event: React.FormEvent) {
    const effects =
      category.transactionCount + category.ruleCount > 0
        ? `\n\n${plural(category.transactionCount, "transação ficará", "transações ficarão")} sem categoria e ${plural(category.ruleCount, "regra será excluída", "regras serão excluídas")}.`
        : "";
    if (!confirm(`Excluir a categoria "${category.name}"?${effects}`)) event.preventDefault();
  }

  return (
    <li className={`flex items-center gap-3 py-2 text-sm ${category.parentId ? "pl-7" : ""}`}>
      <span
        className={`shrink-0 rounded-full ${category.parentId ? "size-3" : "size-4"}`}
        style={{ backgroundColor: category.color }}
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {category.name}
          {projection && <span className="ml-2 text-xs font-normal text-muted-foreground">projeção: {projection.toLowerCase()}</span>}
        </p>
        {(category.ruleCount > 0 || category.fixedNames.length > 0) && (
          <p className="truncate text-xs text-muted-foreground">
            {category.ruleCount > 0 && (
              <Link href={`/settings/rules?category=${category.id}`} className="hover:underline">
                {plural(category.ruleCount, "regra", "regras")} · ver
              </Link>
            )}
            {category.ruleCount > 0 && category.fixedNames.length > 0 && " · "}
            {category.fixedNames.length > 0 && (
              <Link href="/planning/recurring" title={category.fixedNames.join("\n")} className="hover:underline">
                Recorrentes: {shortList(category.fixedNames)}
              </Link>
            )}
          </p>
        )}
      </div>
      <span className="text-muted-foreground">{usage}</span>
      <CategoryDialog
        category={category}
        parents={hasChildren ? [] : parents.filter((p) => p.id !== category.id)}
        trigger={
          <button type="button" className="btn-secondary">
            Editar
          </button>
        }
      />
      <form action={deleteCategory} onSubmit={confirmDelete}>
        <input type="hidden" name="id" value={category.id} />
        <button
          type="submit"
          className="btn-secondary text-destructive disabled:opacity-50"
          disabled={hasChildren}
          title={hasChildren ? "Mova ou exclua as subcategorias antes" : undefined}
        >
          Excluir
        </button>
      </form>
    </li>
  );
}
