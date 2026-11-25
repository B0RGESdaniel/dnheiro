"use client";

import { useState, useTransition } from "react";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { setInvestmentGoal } from "../savings-actions";
import { investmentLabel } from "../savings";
import type { InvestmentChoice } from "../savings-queries";

const NONE = "none";

/** Each investment holding money and the goal it belongs to; changing the select saves. */
export function InvestmentLinks({ investments, goals }: { investments: InvestmentChoice[]; goals: { id: string; name: string }[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function change(investmentId: string, value: string) {
    setError(null);
    startTransition(async () => {
      const result = await setInvestmentGoal(investmentId, value === NONE ? null : value);
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <div className={pending ? "opacity-60" : undefined}>
      <ul className="divide-y divide-zinc-100">
        {investments.map((inv) => (
          <li key={inv.id} className="flex flex-wrap items-center gap-3 py-1.5 text-sm">
            <span className="w-20 text-zinc-500 tabular-nums" title="Quando apareceu no sync">
              {formatIsoDate(inv.firstSeen)}
            </span>
            <span className="min-w-0 flex-1 truncate" title={inv.name}>
              {investmentLabel(inv)}
            </span>
            <span className="w-24 text-right tabular-nums">{formatBRL(inv.balance)}</span>
            <select
              aria-label={`Objetivo de ${investmentLabel(inv)}`}
              value={inv.decided ? (inv.goalId ?? NONE) : ""}
              disabled={pending}
              onChange={(e) => change(inv.id, e.target.value)}
              className="input h-8 w-48 py-0"
            >
              {!inv.decided && <option value="">A decidir</option>}
              <option value={NONE}>Nenhum</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
