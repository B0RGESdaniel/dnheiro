"use client";

import { useState, useTransition } from "react";
import { ColorDot } from "@/components/color-dot";
import { setHoldingFund } from "../actions";
import type { FundOption } from "../queries";

/** Which fund a holding belongs to, with the fund's color beside it. Choosing also confirms it. */
export function HoldingFundSelect({ holdingId, fundId, funds }: { holdingId: string; fundId: string | null; funds: FundOption[] }) {
  const [value, setValue] = useState(fundId ?? "");
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const color = funds.find((f) => f.id === value)?.color;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-1 pl-2 max-sm:flex max-sm:py-0 max-sm:pr-2.5 max-sm:pl-3 ${error ? "border-destructive" : "border-border"} ${pending ? "opacity-60" : ""}`}
    >
      <ColorDot color={color} className="size-2" />
      <select
        aria-label="Motivo da aplicação"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          const previous = value;
          setValue(next);
          setError(false);
          startTransition(async () => {
            const result = await setHoldingFund(holdingId, next);
            if (!result.ok) {
              setValue(previous);
              setError(true);
            }
          });
        }}
        className="max-w-36 bg-transparent text-xs outline-none max-sm:max-w-none max-sm:flex-1 max-sm:py-2.5 max-sm:text-sm"
      >
        {value === "" && <option value="">Sem fundo</option>}
        {funds.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </span>
  );
}
