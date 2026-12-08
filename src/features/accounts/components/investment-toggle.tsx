"use client";

import { propTrigger } from "@/components/detail-panel";
import { OptionSelect } from "@/components/option-select";
import { useRun } from "@/lib/use-run";
import { setCountsAsInvestment } from "../actions";

/**
 * "Conta como investimento", a property of a checking account (brokerage cash): its balance leaves Contas
 * and goes to Investimentos; net worth doesn't change.
 */
export function InvestmentToggle({ accountId, value }: { accountId: string; value: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <span className="flex items-center gap-2">
      {error && <span className="text-xs text-destructive">{error}</span>}
      <OptionSelect
        aria-label="Conta como investimento"
        size="sm"
        className={propTrigger}
        value={value ? "yes" : "no"}
        disabled={pending}
        onValueChange={(next) => run(() => setCountsAsInvestment(accountId, next === "yes"))}
        options={[
          { value: "no", label: "Não" },
          { value: "yes", label: "Sim, saldo vai para Investimentos" },
        ]}
      />
    </span>
  );
}
