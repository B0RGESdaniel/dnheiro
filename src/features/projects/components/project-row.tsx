"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { addDays, formatIsoDate, formatYearMonth, monthRange, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { deleteProject, setProjectArchived } from "../actions";
import { investmentLabel, type SavingsPace } from "../pot";
import type { ProjectListItem, ProjectPot } from "../queries";
import type { ProjectFormState } from "../schema";
import { ProjectItems } from "./project-items";
import { ProjectDialog } from "./project-form";
import { ProjectRuleDialog } from "./project-rule-form";

const initialState: ProjectFormState = { ok: false };

/** The project's transactions, over the months it has any. */
function transactionsHref(projectId: string, first: YearMonth | null, last: YearMonth | null): string {
  const params = new URLSearchParams({ project: projectId });
  if (first && last) {
    params.set("from", `${first}-01`);
    params.set("to", addDays(monthRange(last).end, -1));
  }
  return `/transactions?${params}`;
}

function Amount({ value }: { value: number }) {
  return <span className={`tabular-nums ${value > 0 ? "text-green-700" : ""}`}>{formatBRL(value)}</span>;
}

const DIRECTION_LABEL = { in: "entradas", out: "saídas" } as const;

function paceText(pot: ProjectPot): string {
  const { pace } = pot;
  const statuses: Record<SavingsPace["status"], string> = {
    reached: "alvo atingido",
    overdue: `prazo passou, faltam ${formatBRL(pace.remaining)}`,
    active: `${formatBRL(pace.perMonth)}/mês até ${pot.targetMonth ? formatYearMonth(pot.targetMonth) : ""}`,
    open: `faltam ${formatBRL(pace.remaining)} · sem prazo`,
  };
  return statuses[pace.status];
}

function PotBar({ pot }: { pot: ProjectPot }) {
  const share = Math.min(1, pot.gathered / pot.targetAmount);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-2 w-28 rounded-full bg-zinc-100">
        <span
          className={`block h-2 rounded-full ${pot.pace.status === "overdue" ? "bg-red-500" : "bg-zinc-700"}`}
          style={{ width: `${share * 100}%` }}
        />
      </span>
      <span className="tabular-nums">{Math.floor(share * 100)}%</span>
    </span>
  );
}

/** One line with what matters; expanding shows the pot, items, caixinhas and transactions. */
export function ProjectRow({ project, today }: { project: ProjectListItem; today: string }) {
  const [open, setOpen] = useState(false);
  const [, archiveAction, archiving] = useActionState(setProjectArchived, initialState);
  const [, deleteAction, deleting] = useActionState(deleteProject, initialState);
  const { summary, pot } = project;
  const months = summary.months.length;

  function confirmDelete(event: React.FormEvent) {
    const effects =
      summary.count > 0
        ? `\n\n${summary.count} ${summary.count === 1 ? "transação ficará" : "transações ficarão"} sem projeto (a categoria não muda).`
        : "";
    if (!confirm(`Excluir o projeto "${project.name}"?${effects}`)) event.preventDefault();
  }

  const flow =
    summary.count === 0
      ? null
      : summary.net >= 0
        ? `renda +${formatBRL(summary.net)}`
        : `gasto ${formatBRL(-summary.net)}`;

  return (
    <li className={`text-sm ${project.archived ? "text-zinc-500" : ""}`}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full flex-wrap items-center gap-3 py-3 text-left">
        <span className="w-3 text-zinc-400">{open ? "▾" : "▸"}</span>
        <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: project.color }} />
        <span className="font-medium">{project.name}</span>
        {project.archived && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs">arquivado</span>}
        {pot && <PotBar pot={pot} />}
        <span className="text-zinc-500">
          {[pot && paceText(pot), flow && `${flow}${months > 0 ? ` em ${months} ${months === 1 ? "mês" : "meses"}` : ""}`]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </button>

      {open && (
        <div className="space-y-5 pb-4 pl-6">
          <div className="flex flex-wrap items-center gap-2">
            <ProjectDialog
              project={project}
              trigger={
                <button type="button" className="btn-secondary">
                  Editar
                </button>
              }
            />
            {!project.archived && (
              <ProjectRuleDialog
                projectId={project.id}
                rule={project.rule}
                today={today}
                trigger={
                  <button type="button" className="btn-secondary">
                    {project.rule ? "Regra" : "Criar regra"}
                  </button>
                }
              />
            )}
            <form action={archiveAction}>
              <input type="hidden" name="id" value={project.id} />
              <input type="hidden" name="archived" value={String(!project.archived)} />
              <button type="submit" disabled={archiving} className="btn-secondary">
                {project.archived ? "Reativar" : "Arquivar"}
              </button>
            </form>
            <form action={deleteAction} onSubmit={confirmDelete}>
              <input type="hidden" name="id" value={project.id} />
              <button type="submit" disabled={deleting} className="btn-secondary text-red-600">
                Excluir
              </button>
            </form>
          </div>

          {project.rule && (
            <p className="text-xs text-zinc-500">
              Inbox: {project.rule.matchType === "regex" ? "regex" : "contém"}{" "}
              <code className="rounded bg-zinc-100 px-1">{project.rule.pattern}</code>
              {" · "}
              {project.rule.direction ? `só ${DIRECTION_LABEL[project.rule.direction]}` : "entradas e saídas"} · desde{" "}
              {formatIsoDate(project.rule.since)}
              {project.archived && " (pausada: projeto arquivado)"}
            </p>
          )}

          {pot && (
            <section className="space-y-1">
              <h3 className="font-semibold">Pote</h3>
              <p className="tabular-nums">
                Alvo {formatBRL(pot.targetAmount)}
                {pot.targetMonth && <> até {formatYearMonth(pot.targetMonth)}</>} · no pote {formatBRL(pot.balance)}
                {pot.spent > 0 && <> + já gasto {formatBRL(pot.spent)}</>} = {formatBRL(pot.gathered)}
              </p>
              <ul className="divide-y divide-zinc-100 text-xs text-zinc-600">
                {pot.linked.map((inv) => (
                  <li key={inv.id} className="flex gap-3 py-1">
                    <span className="flex-1 truncate" title={inv.name}>
                      {investmentLabel(inv)} · desde {formatIsoDate(inv.firstSeen)}
                    </span>
                    <span className="tabular-nums">{formatBRL(inv.balance)}</span>
                  </li>
                ))}
                {pot.savedManual > 0 && (
                  <li className="flex gap-3 py-1">
                    <span className="flex-1">
                      Fora das caixinhas{pot.savedUpdatedAt && <> · atualizado em {pot.savedUpdatedAt.toLocaleDateString("pt-BR")}</>}
                    </span>
                    <span className="tabular-nums">{formatBRL(pot.savedManual)}</span>
                  </li>
                )}
              </ul>
              {pot.linked.length === 0 && (
                <p className="text-xs text-zinc-500">Nenhuma caixinha vinculada. Vincule em &quot;Caixinhas nos projetos&quot;, abaixo.</p>
              )}
            </section>
          )}

          <ProjectItems projectId={project.id} items={project.items} outflows={project.outflows} />

          <section className="space-y-2">
            <h3 className="font-semibold">Transações</h3>
            {summary.count === 0 ? (
              <p className="text-zinc-500">
                Nenhuma ainda. Marque em{" "}
                <Link href="/transactions" className="underline">
                  Transações
                </Link>
                : selecione as linhas e use &quot;Definir projeto&quot;.
              </p>
            ) : (
              <>
                <p className="flex flex-wrap gap-3 tabular-nums">
                  <span>
                    entradas <Amount value={summary.income} />
                  </span>
                  <span>
                    saídas <Amount value={summary.expense} />
                  </span>
                  <span className="font-medium">
                    líquido <Amount value={summary.net} />
                  </span>
                  <Link href={transactionsHref(project.id, summary.first, summary.last)} className="text-xs underline">
                    ver {summary.count} {summary.count === 1 ? "transação" : "transações"}
                  </Link>
                </p>
                <table className="text-sm sm:max-w-xl">
                  <thead className="text-left text-xs text-zinc-500">
                    <tr>
                      <th className="py-1 pr-6 font-normal">Mês</th>
                      <th className="py-1 pr-6 text-right font-normal">Entradas</th>
                      <th className="py-1 pr-6 text-right font-normal">Saídas</th>
                      <th className="py-1 text-right font-normal">Líquido</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.months.map((m) => (
                      <tr key={m.month} className="border-t border-zinc-100">
                        <td className="py-1 pr-6 capitalize">{formatYearMonth(m.month)}</td>
                        <td className="py-1 pr-6 text-right">
                          <Amount value={m.income} />
                        </td>
                        <td className="py-1 pr-6 text-right">
                          <Amount value={m.expense} />
                        </td>
                        <td className="py-1 text-right font-medium">
                          <Amount value={m.net} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </section>
        </div>
      )}
    </li>
  );
}
