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

export function CategoryRow({ category }: { category: CategoryListItem }) {
  const usage = plural(category.transactionCount, "transação", "transações");
  const projection = category.projection === "avg3" ? null : METHOD_LABELS[category.projection];

  function confirmDelete(event: React.FormEvent) {
    const effects =
      category.transactionCount + category.ruleCount > 0
        ? `\n\n${plural(category.transactionCount, "transação ficará", "transações ficarão")} sem categoria e ${plural(category.ruleCount, "regra será excluída", "regras serão excluídas")}.`
        : "";
    if (!confirm(`Excluir a categoria "${category.name}"?${effects}`)) event.preventDefault();
  }

  return (
    <li className="flex items-center gap-3 py-2 text-sm">
      <span className="size-4 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {category.name}
          {projection && <span className="ml-2 text-xs font-normal text-zinc-500">projeção: {projection.toLowerCase()}</span>}
        </p>
        {(category.ruleCount > 0 || category.fixedNames.length > 0) && (
          <p className="truncate text-xs text-zinc-500">
            {category.ruleCount > 0 && (
              <Link href={`/rules?category=${category.id}`} className="hover:underline">
                {plural(category.ruleCount, "regra", "regras")} · ver
              </Link>
            )}
            {category.ruleCount > 0 && category.fixedNames.length > 0 && " · "}
            {category.fixedNames.length > 0 && (
              <Link href="/recurring" title={category.fixedNames.join("\n")} className="hover:underline">
                Recorrentes: {shortList(category.fixedNames)}
              </Link>
            )}
          </p>
        )}
      </div>
      <span className="text-zinc-500">{usage}</span>
      <CategoryDialog
        category={category}
        trigger={
          <button type="button" className="btn-secondary">
            Editar
          </button>
        }
      />
      <form action={deleteCategory} onSubmit={confirmDelete}>
        <input type="hidden" name="id" value={category.id} />
        <button type="submit" className="btn-secondary text-red-600">
          Excluir
        </button>
      </form>
    </li>
  );
}
