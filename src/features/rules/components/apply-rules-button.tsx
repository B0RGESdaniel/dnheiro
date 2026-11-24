"use client";

import { useActionState } from "react";
import { applyRulesToUncategorized, type ApplyRulesResult } from "../actions";

export function ApplyRulesButton() {
  const [result, apply, pending] = useActionState<ApplyRulesResult>(applyRulesToUncategorized, null);

  return (
    <form action={apply} className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={pending} className="btn-secondary">
        {pending ? "Aplicando…" : "Aplicar regras às transações sem categoria"}
      </button>
      {result && !pending && (
        <span className="text-sm text-zinc-600">
          {result.categorized} categorizadas · {result.transfers} marcadas como transferência · {result.remaining}{" "}
          continuam sem categoria
        </span>
      )}
    </form>
  );
}
