"use client";

import { useActionState } from "react";
import { applyRulesToUncategorized, type ApplyRulesResult } from "../actions";
import { Button } from "@/components/ui/button";

/** `compact`: the short label in a card header. */
export function ApplyRulesButton({ compact = false }: { compact?: boolean }) {
  const [result, apply, pending] = useActionState<ApplyRulesResult>(applyRulesToUncategorized, null);

  return (
    <form action={apply} className="flex flex-wrap items-center gap-3">
      <Button type="submit" variant="outline" size={compact ? "sm" : "default"} disabled={pending}>
        {pending ? "Aplicando…" : compact ? "Aplicar às sem categoria" : "Aplicar regras às transações sem categoria"}
      </Button>
      {result && !pending && (
        <span className={compact ? "text-xs font-normal text-soft" : "text-sm text-soft"}>
          {result.categorized} categorizadas · {result.transfers} marcadas como transferência · {result.income} como renda · {result.remaining}{" "}
          continuam sem categoria
        </span>
      )}
    </form>
  );
}
