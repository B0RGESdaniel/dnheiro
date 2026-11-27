"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/money";
import { dismissInvestment, removeAllocation, saveAllocation } from "../actions";
import { allocatedValue } from "../reserve";
import type { InvestmentChoice, ReserveOption } from "../queries";
import { formatPercentBp } from "../schema";
import { useRun } from "./use-run";

/** The reserves an investment is allocated to, whole or in part, with the form to allocate the rest. */
export function AllocationEditor({ investment: inv, reserves }: { investment: InvestmentChoice; reserves: ReserveOption[] }) {
  const { pending, error, run } = useRun();
  const used = inv.allocations.reduce((sum, a) => sum + a.shareBp, 0);
  const free = reserves.filter((r) => !inv.allocations.some((a) => a.reserveId === r.id));
  const [reserveId, setReserveId] = useState("");
  const [share, setShare] = useState(formatPercentBp(10000 - used));
  const nameOf = (id: string) => reserves.find((r) => r.id === id)?.name ?? "Reserva arquivada";
  // Like the Inbox: only fixed income (caixinhas, CDBs) is asked about.
  const undecided = inv.type === "FIXED_INCOME" && inv.allocations.length === 0 && !inv.dismissed;

  return (
    <div className={`space-y-1 ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        {inv.allocations.map((a) => (
          <span key={a.reserveId} className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs">
            {nameOf(a.reserveId)} · {formatPercentBp(a.shareBp)}%
            {a.shareBp < 10000 && ` (${formatBRL(allocatedValue(inv.balance, a.shareBp))})`}
            <button
              type="button"
              aria-label={`Tirar de ${nameOf(a.reserveId)}`}
              className="text-faint hover:text-destructive"
              disabled={pending}
              onClick={() => run(() => removeAllocation(inv.id, a.reserveId))}
            >
              ✕
            </button>
          </span>
        ))}
        {inv.dismissed && inv.allocations.length === 0 && <span className="text-xs text-muted-foreground">fora das reservas</span>}
        {used < 10000 && free.length > 0 && (
          <form
            className="inline-flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => saveAllocation({ investmentId: inv.id, reserveId, share }), () => setReserveId(""));
            }}
          >
            <select
              aria-label="Reserva"
              value={reserveId}
              onChange={(e) => setReserveId(e.target.value)}
              className="input h-7 w-44 py-0 text-xs"
            >
              <option value="">{undecided ? "Reserva a decidir…" : "Alocar em…"}</option>
              {free.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            {reserveId !== "" && (
              <>
                <input
                  value={share}
                  onChange={(e) => setShare(e.target.value)}
                  inputMode="decimal"
                  aria-label="Percentual do ativo"
                  className="input h-7 w-16 py-0 text-right text-xs"
                />
                <span className="text-xs text-muted-foreground">%</span>
                <Button type="submit" size="sm" variant="outline" className="h-7" disabled={pending}>
                  Alocar
                </Button>
              </>
            )}
          </form>
        )}
        {undecided && (
          <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={pending} onClick={() => run(() => dismissInvestment(inv.id))}>
            Não é de reserva
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
