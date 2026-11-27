"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { investmentLabel } from "@/features/investments/investments";
import { formatIsoDate, formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { addMilestone, deleteMilestone, deleteReserve, removeAllocation, setReserveArchived } from "../actions";
import type { ReserveListItem } from "../queries";
import { formatPercentBp } from "../schema";
import { ReserveDialog } from "./reserve-form";
import { useRun } from "./use-run";

/** "R$ X/mês sem rendimento · ~R$ Y/mês com rendimento", or where it stands without a pace. */
export function paceText(reserve: ReserveListItem): string {
  const { pace } = reserve;
  if (pace.status === "reached") return "meta atingida";
  if (pace.status === "overdue") return `prazo passou, faltam ${formatBRL(pace.remaining)}`;
  if (pace.status === "open") return `faltam ${formatBRL(pace.remaining)} · sem prazo`;
  const until = reserve.targetMonth ? ` até ${formatYearMonth(reserve.targetMonth)}` : "";
  const withYield =
    pace.perMonthWithYield < pace.perMonth ? ` · ~${formatBRL(pace.perMonthWithYield)}/mês com rendimento` : "";
  return `${formatBRL(pace.perMonth)}/mês sem rendimento${withYield}${until}`;
}

export function ProgressBar({ value, target, alert = false }: { value: number; target: number; alert?: boolean }) {
  const share = target > 0 ? Math.min(1, value / target) : 0;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-2 w-28 rounded-full bg-muted">
        <span className={`block h-2 rounded-full ${alert ? "bg-negative-strong" : "bg-bar"}`} style={{ width: `${share * 100}%` }} />
      </span>
      <span className="tabular-nums">{Math.floor(share * 100)}%</span>
    </span>
  );
}

type Props = { reserve: ReserveListItem; projects: { id: string; name: string }[]; summary?: string };

/** One line with what matters; expanding shows what is in it, the milestones and the actions. */
export function ReserveRow({ reserve, projects, summary }: Props) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useRun();
  const [milestone, setMilestone] = useState("");

  function confirmDelete() {
    if (confirm(`Excluir a reserva "${reserve.name}"?\n\nOs ativos alocados a ela voltam a ficar sem reserva.`)) {
      run(() => deleteReserve(reserve.id));
    }
  }

  return (
    <li className={`text-sm ${reserve.archived ? "text-muted-foreground" : ""}`}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full flex-wrap items-center gap-3 py-3 text-left">
        <span className="w-3 text-faint">{open ? "▾" : "▸"}</span>
        <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: reserve.color }} />
        <span className="font-medium">{reserve.name}</span>
        {reserve.archived && <span className="rounded bg-muted px-1.5 py-0.5 text-xs">arquivada</span>}
        <ProgressBar value={reserve.gathered} target={reserve.targetAmount} alert={reserve.pace.status === "overdue"} />
        <span className="tabular-nums">
          {formatBRL(reserve.gathered)} de {formatBRL(reserve.targetAmount)}
        </span>
        <span className="text-muted-foreground">{summary ?? paceText(reserve)}</span>
      </button>

      {open && (
        <div className={`space-y-5 pb-4 pl-6 ${pending ? "opacity-60" : ""}`}>
          <div className="flex flex-wrap items-center gap-2">
            <ReserveDialog
              reserve={reserve}
              projects={projects}
              trigger={
                <button type="button" className="btn-secondary">
                  Editar
                </button>
              }
            />
            <button type="button" className="btn-secondary" disabled={pending} onClick={() => run(() => setReserveArchived(reserve.id, !reserve.archived))}>
              {reserve.archived ? "Reativar" : "Arquivar"}
            </button>
            <button type="button" className="btn-secondary text-destructive" disabled={pending} onClick={confirmDelete}>
              Excluir
            </button>
          </div>

          {reserve.project && (
            <p className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: reserve.project.color }} />
              Projeto: {reserve.project.name}
              {reserve.spent > 0 && <span className="text-muted-foreground tabular-nums">· já gastou {formatBRL(reserve.spent)}</span>}
              <Link href="/planning/projects" className="text-xs underline">
                ver em Projetos
              </Link>
            </p>
          )}

          <section className="space-y-1">
            <h3 className="font-semibold">Onde está</h3>
            <p className="tabular-nums text-soft">
              {formatBRL(reserve.balance)} guardado
              {reserve.spent > 0 && <> + {formatBRL(reserve.spent)} já gasto no projeto</>} = {formatBRL(reserve.gathered)}
              {reserve.monthlyRate > 0 && (
                <> · rende ~{(reserve.monthlyRate * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% a.m. pelos ativos</>
              )}
            </p>
            <ul className="divide-y divide-divider text-xs text-soft">
              {reserve.allocated.map((inv) => (
                <li key={inv.id} className="flex items-center gap-3 py-1">
                  <span className="flex-1 truncate" title={inv.name}>
                    {investmentLabel(inv)} · desde {formatIsoDate(inv.firstSeen)}
                    {inv.shareBp < 10000 && ` · ${formatPercentBp(inv.shareBp)}% de ${formatBRL(inv.balance)}`}
                  </span>
                  <span className="tabular-nums">{formatBRL(inv.value)}</span>
                  <button
                    type="button"
                    className="text-faint hover:text-destructive"
                    aria-label={`Tirar ${investmentLabel(inv)} da reserva`}
                    disabled={pending}
                    onClick={() => run(() => removeAllocation(inv.id, reserve.id))}
                  >
                    ✕
                  </button>
                </li>
              ))}
              {reserve.savedManual > 0 && (
                <li className="flex gap-3 py-1">
                  <span className="flex-1">
                    Fora dos ativos{reserve.savedUpdatedAt && <> · atualizado em {reserve.savedUpdatedAt.toLocaleDateString("pt-BR")}</>}
                  </span>
                  <span className="tabular-nums">{formatBRL(reserve.savedManual)}</span>
                  <span className="w-3" />
                </li>
              )}
            </ul>
            <Link href="/net-worth" className="text-xs underline">
              alocar ativos em Investimentos
            </Link>
            {reserve.allocated.length === 0 && (
              <p className="text-xs text-muted-foreground">Nenhum ativo alocado.</p>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold">Marcos</h3>
            {reserve.milestones.length > 0 && (
              <ul className="divide-y divide-divider">
                {reserve.milestones.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-1">
                    <span className="w-24 tabular-nums">{formatBRL(m.amount)}</span>
                    <span className={`flex-1 text-xs ${m.reachedOn ? "text-positive" : "text-muted-foreground"}`}>
                      {m.reachedOn
                        ? `alcançado em ${formatIsoDate(m.reachedOn)}`
                        : m.amount === reserve.nextStep
                          ? `próximo · faltam ${formatBRL(Math.max(0, m.amount - reserve.gathered))}`
                          : "a alcançar"}
                    </span>
                    <button
                      type="button"
                      className="text-faint hover:text-destructive"
                      aria-label={`Excluir marco de ${formatBRL(m.amount)}`}
                      disabled={pending}
                      onClick={() => run(() => deleteMilestone(m.id))}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => addMilestone(reserve.id, { amount: milestone }), () => setMilestone(""));
              }}
            >
              <input
                value={milestone}
                onChange={(e) => setMilestone(e.target.value)}
                inputMode="decimal"
                placeholder="R$ do marco"
                aria-label="Valor do marco"
                className="input h-8 w-36 py-0"
              />
              <Button type="submit" size="sm" variant="outline" disabled={pending || milestone.trim() === ""}>
                Adicionar marco
              </Button>
            </form>
            <p className="text-xs text-muted-foreground">Etapas até a meta; cada uma guarda a data em que foi alcançada.</p>
          </section>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </li>
  );
}
