"use client";

import { PropValue, propButton } from "@/components/detail-panel";
import { useState } from "react";
import { useRun } from "@/lib/use-run";
import { setLiquidityOverride } from "../actions";

/** The holding's liquidity; click to type one (empty goes back to the derived value). */
export function LiquidityCell({ id, label, override }: { id: string; label: string | null; override: string | null }) {
  const { pending, error, run } = useRun();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(override ?? "");

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={propButton}
        title={override ? "Definida por você · clique para mudar" : "Calculada · clique para definir"}
      >
        <PropValue muted={!label} edit>
          {label ?? "—"}
          {override && <span className="text-muted-foreground">*</span>}
        </PropValue>
      </button>
    );
  }
  return (
    <form
      className={pending ? "opacity-60" : ""}
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim() === (override ?? "")) return setEditing(false);
        run(() => setLiquidityOverride(id, value), () => setEditing(false));
      }}
    >
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
        }}
        onBlur={(e) => e.currentTarget.form?.requestSubmit()}
        placeholder={override ? "" : (label ?? "ex.: D+30")}
        aria-label="Liquidez"
        className="input h-7 w-32 py-0 text-xs"
      />
      {error && <span className="block text-xs text-destructive">{error}</span>}
    </form>
  );
}
