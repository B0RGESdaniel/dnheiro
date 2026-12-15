"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { ColorPill } from "@/components/color-pill";
import { groupRules } from "../group";
import type { RuleListItem } from "../queries";
import { MATCH_TYPE_LABELS } from "../schema";
import { RuleDialog } from "./rule-form";

type CategoryOption = { id: string; name: string; color?: string };

/** Every rule, grouped by what it sets, with a search over pattern and destination. */
export function RuleList({ rules, categories }: { rules: RuleListItem[]; categories: CategoryOption[] }) {
  const [query, setQuery] = useState("");
  const groups = groupRules(rules, query);

  return (
    <div className="mt-4">
      <label className="input flex max-w-md items-center gap-2 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="sr-only">Buscar regra</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por padrão ou categoria"
          className="min-w-0 flex-1 bg-transparent text-caption outline-none placeholder:text-faint"
        />
      </label>
      {groups.length === 0 ? (
        <p className="mt-4 text-caption text-muted-foreground">Nenhuma regra encontrada.</p>
      ) : (
        <div className="mt-5 space-y-6">
          {groups.map((group) => (
            <section key={group.key} aria-label={group.name}>
              <h3 className="mb-1 flex items-center gap-2 text-caption">
                {group.color ? <ColorPill color={group.color}>{group.name}</ColorPill> : <span className="text-muted-foreground">{group.name}</span>}
                <span className="text-xs text-muted-foreground">{group.rules.length}</span>
              </h3>
              <ul className="ml-2 border-l border-border pl-2">
                {group.rules.map((rule) => (
                  <li key={rule.id}>
                    <RuleDialog
                      rule={rule}
                      categories={categories}
                      trigger={
                        // On the phone two lines: the whole pattern, then its type and priority.
                        <button type="button" className="flex w-full flex-col items-start gap-1 rounded-[10px] px-2.5 py-2 text-left hover:bg-muted sm:flex-row sm:items-center sm:gap-3">
                          <span className="w-14 shrink-0 text-xs text-muted-foreground max-sm:hidden">{MATCH_TYPE_LABELS[rule.matchType]}</span>
                          <span className="w-full min-w-0 sm:flex-1">
                            <code className="block w-fit max-w-full rounded-md border border-border bg-sunken px-2 py-0.5 font-mono text-xs break-all sm:truncate">{rule.pattern}</code>
                          </span>
                          <span className="text-xs text-muted-foreground">
                            <span className="sm:hidden">{MATCH_TYPE_LABELS[rule.matchType]} · </span>prioridade {rule.priority}
                          </span>
                        </button>
                      }
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
