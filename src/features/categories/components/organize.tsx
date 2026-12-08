"use client";

import { useState, useTransition } from "react";
import { propTrigger } from "@/components/detail-panel";
import { OptionSelect } from "@/components/option-select";
import { setExcluded } from "../actions";

/** Whether the category counts in spending, as a property of its panel. Excluded: out of spending, income and the budget. */
export function CountsToggle({ categoryId, excluded }: { categoryId: string; excluded: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {error && <span className="text-xs text-destructive">{error}</span>}
      <OptionSelect
        aria-label="Conta no gasto"
        size="sm"
        className={propTrigger}
        value={excluded ? "no" : "yes"}
        disabled={pending}
        onValueChange={(next) =>
          start(async () => {
            const result = await setExcluded(categoryId, next === "no");
            setError(result.ok ? null : (result.message ?? "Não deu certo"));
          })
        }
        options={[
          { value: "yes", label: "Sim" },
          { value: "no", label: "Não, fica fora do gasto" },
        ]}
      />
    </span>
  );
}
