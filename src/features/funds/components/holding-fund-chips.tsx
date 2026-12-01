"use client";

import { useState, useTransition } from "react";
import { ColorDot } from "@/components/color-dot";
import { formatShortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { setHoldingFund } from "../actions";
import type { FundOption, PendingHolding } from "../queries";

/** A new holding: its motivo, the current one pre-selected. One click confirms. */
export function HoldingFundChips({ holding, funds }: { holding: PendingHolding; funds: FundOption[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function choose(fundId: string) {
    setError(null);
    startTransition(async () => {
      const result = await setHoldingFund(holding.id, fundId);
      if (!result.ok) setError(result.message ?? "Não deu certo");
    });
  }

  return (
    <div className="space-y-2">
      <p className="text-sm">
        <span className="font-medium">Nova aplicação · {formatBRL(holding.balance)}</span>
        <span className="block truncate text-xs text-muted-foreground" title={holding.name}>
          {holding.name}
          {holding.institution && ` · ${holding.institution}`} · desde {formatShortDate(holding.firstSeen)}
        </span>
      </p>
      <div role="group" aria-label="Motivo da aplicação" className="flex flex-wrap gap-1.5">
        {funds.map((f) => (
          <button
            key={f.id}
            type="button"
            disabled={pending}
            onClick={() => choose(f.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs disabled:opacity-50 ${
              f.id === holding.fundId ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"
            }`}
          >
            <ColorDot color={f.color} className="size-1.5" />
            {f.name}
          </button>
        ))}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
