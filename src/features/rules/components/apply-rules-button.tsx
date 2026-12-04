"use client";

import { useActionState } from "react";
import { applyRulesToUncategorized, type ApplyRulesResult } from "../actions";

/** `compact`: the short label in a card header. */
export function ApplyRulesButton({ compact = false }: { compact?: boolean }) {
  const [result, apply, pending] = useActionState<ApplyRulesResult>(applyRulesToUncategorized, null);

  return (
    <form action={apply} className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={pending} className={compact ? "btn-secondary px-2.5 py-1 text-xs" : "btn-secondary"}>
        {pending ? "Aplicando…" : compact ? "Aplicar às sem categoria" : "Aplicar regras às transações sem categoria"}
      </button>
      {result && !pending && (
        <span className={compact ? "text-xs font-normal text-soft" : "text-sm text-soft"}>
          {result.categorized} categorizadas · {result.transfers} marcadas como transferência · {result.income} como renda · {result.remaining}{" "}
          continuam sem categoria
        </span>
      )}
    </form>
  );
}
