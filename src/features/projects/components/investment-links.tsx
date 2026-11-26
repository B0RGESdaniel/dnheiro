"use client";

import { useState, useTransition } from "react";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { setInvestmentProject } from "../actions";
import { investmentLabel } from "../pot";
import type { InvestmentChoice, ProjectOption } from "../queries";

const NONE = "none";

/** Each investment holding money and the project pot it belongs to; changing the select saves. */
export function InvestmentLinks({ investments, projects }: { investments: InvestmentChoice[]; projects: ProjectOption[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function change(investmentId: string, value: string) {
    setError(null);
    startTransition(async () => {
      const result = await setInvestmentProject(investmentId, value === NONE ? null : value);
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
              aria-label={`Projeto de ${investmentLabel(inv)}`}
              value={inv.decided ? (inv.projectId ?? NONE) : ""}
              disabled={pending}
              onChange={(e) => change(inv.id, e.target.value)}
              className="input h-8 w-48 py-0"
            >
              {!inv.decided && <option value="">A decidir</option>}
              <option value={NONE}>Nenhum</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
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
