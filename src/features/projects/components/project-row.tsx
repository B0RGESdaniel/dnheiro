"use client";

import Link from "next/link";
import { useActionState, useCallback, useState } from "react";
import { addDays, formatIsoDate, formatYearMonth, monthRange, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { deleteProject, setProjectArchived } from "../actions";
import type { ProjectListItem } from "../queries";
import type { ProjectFormState } from "../schema";
import { ProjectForm } from "./project-form";
import { ProjectRuleForm } from "./project-rule-form";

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

/** `today` comes from the server (São Paulo), as the rule's default start. */
export function ProjectRow({ project, today }: { project: ProjectListItem; today: string }) {
  const [editing, setEditing] = useState(false);
  const [editingRule, setEditingRule] = useState(false);
  const stopEditingRule = useCallback(() => setEditingRule(false), []);
  const [open, setOpen] = useState(false);
  const [, archiveAction, archiving] = useActionState(setProjectArchived, initialState);
  const [, deleteAction, deleting] = useActionState(deleteProject, initialState);
  const stopEditing = useCallback(() => setEditing(false), []);
  const { summary } = project;

  if (editing) {
    return (
      <li className="py-3">
        <ProjectForm project={project} onDone={stopEditing} />
      </li>
    );
  }

  function confirmDelete(event: React.FormEvent) {
    const effects =
      summary.count > 0
        ? `\n\n${summary.count} ${summary.count === 1 ? "transação ficará" : "transações ficarão"} sem projeto (a categoria não muda).`
        : "";
    if (!confirm(`Excluir o projeto "${project.name}"?${effects}`)) event.preventDefault();
  }

  return (
    <li className={`space-y-2 py-3 text-sm ${project.archived ? "text-zinc-500" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="size-4 shrink-0 rounded-full" style={{ backgroundColor: project.color }} />
        <span className="font-medium">{project.name}</span>
        {project.archived && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs">arquivado</span>}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setEditing(true)} className="btn-secondary">
            Editar
          </button>
          {!project.archived && (
            <button type="button" onClick={() => setEditingRule(!editingRule)} className="btn-secondary">
              {project.rule ? "Regra" : "Criar regra"}
            </button>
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
        </span>
      </div>

      {project.rule && !editingRule && (
        <p className="text-xs text-zinc-500">
          Inbox: {project.rule.matchType === "regex" ? "regex" : "contém"}{" "}
          <code className="rounded bg-zinc-100 px-1">{project.rule.pattern}</code>
          {" · "}
          {project.rule.direction ? `só ${DIRECTION_LABEL[project.rule.direction]}` : "entradas e saídas"} · desde{" "}
          {formatIsoDate(project.rule.since)}
          {project.archived && " (pausada: projeto arquivado)"}
        </p>
      )}
      {editingRule && <ProjectRuleForm projectId={project.id} rule={project.rule} today={today} onDone={stopEditingRule} />}

      {summary.count === 0 ? (
        <p className="text-zinc-500">
          Nenhuma transação ainda. Marque em{" "}
          <Link href="/transactions" className="underline">
            Transações
          </Link>
          : selecione as linhas e use &quot;Definir projeto&quot;.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 sm:max-w-xl">
            <div className="rounded-md border border-zinc-200 px-3 py-2">
              <dt className="text-zinc-500">Entradas</dt>
              <dd><Amount value={summary.income} /></dd>
            </div>
            <div className="rounded-md border border-zinc-200 px-3 py-2">
              <dt className="text-zinc-500">Saídas</dt>
              <dd><Amount value={summary.expense} /></dd>
            </div>
            <div className="rounded-md border border-zinc-200 px-3 py-2">
              <dt className="text-zinc-500">Líquido</dt>
              <dd className="font-semibold"><Amount value={summary.net} /></dd>
            </div>
          </dl>
          <p className="flex flex-wrap gap-3 text-xs text-zinc-500">
            <span>
              {summary.count} {summary.count === 1 ? "transação" : "transações"}
            </span>
            <Link href={transactionsHref(project.id, summary.first, summary.last)} className="underline">
              Ver transações
            </Link>
            <button type="button" onClick={() => setOpen(!open)} className="underline">
              {open ? "Esconder meses" : "Mês a mês"}
            </button>
          </p>
          {open && (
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
                    <td className="py-1 pr-6 text-right"><Amount value={m.income} /></td>
                    <td className="py-1 pr-6 text-right"><Amount value={m.expense} /></td>
                    <td className="py-1 text-right font-medium"><Amount value={m.net} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </li>
  );
}
