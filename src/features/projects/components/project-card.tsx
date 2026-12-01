"use client";

import Link from "next/link";
import { useActionState } from "react";
import { addDays, formatIsoDate, formatShortDate, formatYearMonth, monthRange, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { deleteProject } from "../actions";
import type { ProjectListItem } from "../queries";
import type { ProjectFormState } from "../schema";
import { CompleteButton } from "./complete-button";
import { ProjectDialog } from "./project-form";
import { ProjectRuleDialog } from "./project-rule-form";

const initialState: ProjectFormState = { ok: false };

const BARS = 6;

const shortMonth = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!.slice(0, 3);

/** "out–nov/26", or one month. */
function span(first: YearMonth | null, last: YearMonth | null): string | null {
  if (!first || !last) return null;
  const year = `/${last.slice(2, 4)}`;
  return first === last ? `${shortMonth(last)}${year}` : `${shortMonth(first)}${first.slice(0, 4) === last.slice(0, 4) ? "" : `/${first.slice(2, 4)}`}–${shortMonth(last)}${year}`;
}

/** The project's transactions, over the months it has any. */
function transactionsHref(projectId: string, first: YearMonth | null, last: YearMonth | null): string {
  const params = new URLSearchParams({ project: projectId });
  if (first && last) {
    params.set("from", `${first}-01`);
    params.set("to", addDays(monthRange(last).end, -1));
  }
  return `/transactions?${params}`;
}

const DIRECTION_LABEL = { in: "só entradas", out: "só saídas" } as const;

const action = "text-xs text-muted-foreground hover:text-foreground";

/** A tag: what came in and went out with it, month by month, and its latest transactions. */
export function ProjectCard({ project, today }: { project: ProjectListItem; today: string }) {
  const [, deleteAction, deleting] = useActionState(deleteProject, initialState);
  const { summary, rule } = project;
  const bars = summary.months.slice(0, BARS).reverse();
  const max = Math.max(1, ...bars.map((m) => Math.max(m.income, -m.expense)));

  function confirmDelete(event: React.FormEvent) {
    const effects =
      summary.count > 0
        ? `\n\n${summary.count} ${summary.count === 1 ? "transação ficará" : "transações ficarão"} sem tag (a categoria não muda).`
        : "";
    if (!confirm(`Excluir a tag "${project.name}"?${effects}`)) event.preventDefault();
  }

  return (
    <section aria-label={project.name} className={`card ${project.completedOn ? "opacity-75" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: project.color }} />
        <h2 className="text-base font-semibold">{project.name}</h2>
        <span className="text-xs text-muted-foreground">
          {project.completedOn ? `concluída em ${formatIsoDate(project.completedOn)}` : span(summary.first, summary.last)}
        </span>
        <span className="ml-auto flex items-center gap-3">
          <ProjectDialog
            project={project}
            trigger={
              <button type="button" className={action}>
                Editar
              </button>
            }
          />
          {!project.completedOn && (
            <ProjectRuleDialog
              projectId={project.id}
              rule={rule}
              today={today}
              trigger={
                <button type="button" className={action}>
                  {rule ? "Padrão" : "Criar padrão"}
                </button>
              }
            />
          )}
          <CompleteButton project={project} className={action} />
          <form action={deleteAction} onSubmit={confirmDelete}>
            <input type="hidden" name="id" value={project.id} />
            <button type="submit" disabled={deleting} className="text-xs text-muted-foreground hover:text-destructive">
              Excluir
            </button>
          </form>
        </span>
      </div>

      {rule && (
        <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs text-soft">
          <span className="shrink-0">sugere quando {rule.matchType === "regex" ? "casa com" : "contém"}</span>
          <code className="truncate font-mono text-[11.5px]">{rule.pattern}</code>
          <span className="shrink-0 text-muted-foreground">
            {rule.direction && `· ${DIRECTION_LABEL[rule.direction]} `}· desde {formatShortDate(rule.since)}
          </span>
        </p>
      )}

      {summary.count === 0 ? (
        <p className="pt-4 text-sm text-muted-foreground">
          Nenhuma transação ainda. Marque em{" "}
          <Link href="/transactions" className="underline">
            Transações
          </Link>{" "}
          (selecione as linhas e escolha a tag na barra de seleção) ou crie um padrão para receber sugestões.
        </p>
      ) : (
        <>
          <dl className="mt-3.5 grid grid-cols-3 gap-2">
            <Total label="Entrou" value={summary.income} className={summary.income > 0 ? "text-positive" : ""} />
            <Total label="Saiu" value={-summary.expense} />
            <Total label="Resultado" value={summary.net} signed />
          </dl>
          <div aria-label="Por mês" className="mt-3 flex h-16 items-end gap-1.5">
            {bars.map((m) => (
              <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-[11px] text-muted-foreground">
                <div className="flex w-full flex-1 items-end justify-center gap-0.5" title={`${formatYearMonth(m.month)}: entrou ${formatBRL(m.income)}, saiu ${formatBRL(-m.expense)}`}>
                  {m.income > 0 && <span className="w-full max-w-6 rounded-t" style={{ height: `${(m.income / max) * 100}%`, backgroundColor: project.color }} />}
                  {m.expense < 0 && <span className="w-full max-w-6 rounded-t bg-soft" style={{ height: `${(-m.expense / max) * 100}%` }} />}
                </div>
                {shortMonth(m.month)}
              </div>
            ))}
            {Array.from({ length: BARS - bars.length }, (_, i) => (
              <div key={i} className="flex-1" />
            ))}
          </div>

          <h3 className="mt-4 mb-1 flex justify-between text-xs tracking-wide text-muted-foreground uppercase">
            <span>Últimas transações</span>
            <span>{summary.count}</span>
          </h3>
          <ul className="divide-y divide-divider text-sm">
            {project.recent.map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate" title={t.description}>
                  {t.description} <span className="text-xs text-muted-foreground">{formatShortDate(t.date)}</span>
                </span>
                <span className={`tabular-nums ${t.amount > 0 ? "text-positive" : ""}`}>{formatBRL(t.amount)}</span>
              </li>
            ))}
          </ul>
          <Link href={transactionsHref(project.id, summary.first, summary.last)} className="mt-2 inline-block text-sm text-primary hover:underline">
            Ver {summary.count === 1 ? "a transação" : `as ${summary.count}`} em Transações →
          </Link>
        </>
      )}

      {project.planned.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 flex justify-between text-xs tracking-wide text-muted-foreground uppercase">
            <span>Gastos previstos</span>
            <span className="tabular-nums">{formatBRL(project.planned.reduce((s, p) => s + p.amount, 0))}</span>
          </h3>
          <ul className="divide-y divide-divider text-sm">
            {project.planned.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate">
                  {p.name} <span className="text-xs text-muted-foreground">{shortMonth(p.month)}</span>
                </span>
                <span className="tabular-nums">{formatBRL(p.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Total({ label, value, className = "", signed = false }: { label: string; value: number; className?: string; signed?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`text-lg font-medium tabular-nums ${className}`}>
        {signed && value > 0 ? "+" : ""}
        {formatBRL(value)}
      </dd>
    </div>
  );
}
