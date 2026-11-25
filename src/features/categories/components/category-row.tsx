"use client";

import Link from "next/link";
import { useActionState, useCallback, useState } from "react";
import { deleteCategory } from "../actions";
import type { CategoryListItem } from "../queries";
import type { CategoryFormState } from "../schema";
import { CategoryForm } from "./category-form";

const initialState: CategoryFormState = { ok: false };

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const SHOWN = 4;

/** "UBER, 99, IFOOD +2". */
function shortList(items: string[]): string {
  const rest = items.length - SHOWN;
  return items.slice(0, SHOWN).join(", ") + (rest > 0 ? ` +${rest}` : "");
}

export function CategoryRow({ category }: { category: CategoryListItem }) {
  const [editing, setEditing] = useState(false);
  const [, deleteAction, deleting] = useActionState(deleteCategory, initialState);
  const stopEditing = useCallback(() => setEditing(false), []);

  if (editing) {
    return (
      <li className="py-2">
        <CategoryForm category={category} onDone={stopEditing} />
      </li>
    );
  }

  const usage = `${plural(category.transactionCount, "transação", "transações")} · ${plural(category.ruleCount, "regra", "regras")}`;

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
        <p className="font-medium">{category.name}</p>
        {(category.rulePatterns.length > 0 || category.fixedNames.length > 0) && (
          <p className="truncate text-xs text-zinc-500">
            {category.rulePatterns.length > 0 && (
              <span title={category.rulePatterns.join("\n")}>Regras: {shortList(category.rulePatterns)}</span>
            )}
            {category.rulePatterns.length > 0 && category.fixedNames.length > 0 && " · "}
            {category.fixedNames.length > 0 && (
              <Link href="/recurring" title={category.fixedNames.join("\n")} className="hover:underline">
                Fixos: {shortList(category.fixedNames)}
              </Link>
            )}
          </p>
        )}
      </div>
      <span className="text-zinc-500">{usage}</span>
      <button type="button" onClick={() => setEditing(true)} className="btn-secondary">
        Editar
      </button>
      <form action={deleteAction} onSubmit={confirmDelete}>
        <input type="hidden" name="id" value={category.id} />
        <button type="submit" disabled={deleting} className="btn-secondary text-red-600">
          Excluir
        </button>
      </form>
    </li>
  );
}
