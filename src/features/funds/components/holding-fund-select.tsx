"use client";

import { useEffect, useState, useTransition } from "react";
import { ColorDot } from "@/components/color-dot";
import { setHoldingFund } from "../actions";
import type { FundOption } from "../queries";

/**
 * Which fund a holding belongs to, with the fund's color beside it. Choosing saves (and confirms) it
 * right away, so a short "salvo" says it went through; choosing again is the undo.
 */
export function HoldingFundSelect({ holdingId, fundId, funds }: { holdingId: string; fundId: string | null; funds: FundOption[] }) {
  const [value, setValue] = useState(fundId ?? "");
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const color = funds.find((f) => f.id === value)?.color;

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(timer);
  }, [saved]);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-1 pl-2 has-[select:focus-visible]:border-ring has-[select:focus-visible]:ring-[3px] has-[select:focus-visible]:ring-ring/50 max-sm:flex max-sm:py-0 max-sm:pr-2.5 max-sm:pl-3 ${error ? "border-destructive" : "border-border"} ${pending ? "opacity-60" : ""}`}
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
          setSaved(false);
          startTransition(async () => {
            const result = await setHoldingFund(holdingId, next);
            if (result.ok) return setSaved(true);
            setValue(previous);
            setError(true);
          });
        }}
        className="max-w-36 bg-transparent text-xs outline-none max-sm:max-w-none max-sm:flex-1 max-sm:py-2.5 max-sm:text-sm"
      >
        {value === "" && <option value="">Sem motivo</option>}
        {funds.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      <span aria-live="polite" className="text-xs text-positive empty:-ml-1.5">
        {saved ? "salvo" : error ? <span className="text-destructive">não salvou</span> : null}
      </span>
    </span>
  );
}
