"use client";

import { deleteRule } from "../actions";
import type { RuleListItem } from "../queries";
import { MATCH_TYPE_LABELS } from "../schema";
import { RuleDialog } from "./rule-form";

type Props = { rule: RuleListItem; categories: { id: string; name: string }[] };

export function RuleRow({ rule, categories }: Props) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <span className="w-14 text-muted-foreground">{MATCH_TYPE_LABELS[rule.matchType]}</span>
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1">{rule.pattern}</code>
      {rule.action === "transfer" ? (
        <span className="text-soft">⇄ Transferência</span>
      ) : (
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-full" style={{ backgroundColor: rule.categoryColor ?? undefined }} />
          {rule.categoryName}
        </span>
      )}
      <span className="w-20 text-right text-muted-foreground" title="Prioridade">
        prior. {rule.priority}
      </span>
      <RuleDialog
        rule={rule}
        categories={categories}
        trigger={
          <button type="button" className="btn-secondary">
            Editar
          </button>
        }
      />
      <form
        action={deleteRule}
        onSubmit={(e) => {
          if (!confirm(`Excluir a regra "${rule.pattern}"?`)) e.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={rule.id} />
        <button type="submit" className="btn-secondary text-destructive">
          Excluir
        </button>
      </form>
    </li>
  );
}
