"use client";

import { useRun } from "@/lib/use-run";
import { setCountsAsInvestment } from "../actions";

/** "Tratar como investimento" for a checking account (brokerage cash). */
export function InvestmentToggle({ accountId, value }: { accountId: string; value: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <div className={pending ? "opacity-60" : ""}>
      <label className="flex cursor-pointer items-start justify-between gap-3 text-[13px]">
        <span>
          Tratar como investimento
          <span className="mt-0.5 block text-xs text-muted-foreground">
            Para contas de corretora: o saldo sai de Contas e entra em Investimentos. O patrimônio não muda.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={value}
          disabled={pending}
          onChange={(e) => run(() => setCountsAsInvestment(accountId, e.target.checked))}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
      </label>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}
