"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { startTransition, useActionState, useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { ColorDot } from "@/components/color-dot";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { addDays, formatIsoDate, formatShortDate, monthRange, type IsoDate, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { completeProject, deleteProject, reopenProject } from "../actions";
import type { ProjectListItem } from "../queries";
import type { ProjectFormState } from "../schema";
import { span } from "../format";
import { ProjectDialog } from "./project-form";
import { ProjectRuleDialog } from "./project-rule-form";

const DIRECTION_LABEL = { in: "só entradas", out: "só saídas" } as const;

/** The tag's transactions, over the months it has any. */
function transactionsHref(projectId: string, first: YearMonth | null, last: YearMonth | null): string {
  const params = new URLSearchParams({ project: projectId });
  if (first && last) {
    params.set("from", `${first}-01`);
    params.set("to", addDays(monthRange(last).end, -1));
  }
  return `/transactions?${params}`;
}

/** The tags as rows: totals, the pattern that suggests them, and every action on one tag. */
export function ProjectList({ projects, today }: { projects: ProjectListItem[]; today: IsoDate }) {
  return (
    <ul className="divide-y divide-divider">
      {projects.map((p) => (
        <ProjectRow key={p.id} project={p} today={today} />
      ))}
    </ul>
  );
}

const initialState: ProjectFormState = { ok: false };

function ProjectRow({ project: p, today }: { project: ProjectListItem; today: IsoDate }) {
  const [, deleteAction, deleting] = useActionState(deleteProject, initialState);
  const [toggling, startToggle] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"edit" | "rule" | null>(null);
  const setOpen = (which: "edit" | "rule") => (open: boolean) => setDialog(open ? which : null);
  const confirm = useConfirm();
  const { summary, rule } = p;
  const pending = deleting || toggling;

  async function confirmDelete() {
    const effects =
      summary.count > 0
        ? `${summary.count} ${summary.count === 1 ? "transação ficará" : "transações ficarão"} sem tag (a categoria não muda).`
        : undefined;
    if (await confirm({ title: `Excluir a tag "${p.name}"?`, description: effects, action: "Excluir", destructive: true })) {
      const data = new FormData();
      data.set("id", p.id);
      startTransition(() => deleteAction(data));
    }
  }

  async function toggleCompleted() {
    if (
      !p.completedOn &&
      !(await confirm({
        title: `Concluir "${p.name}"?`,
        description: "Sai dos seletores e das sugestões; as transações continuam com a tag.",
        action: "Concluir",
      }))
    ) {
      return;
    }
    setError(null);
    startToggle(async () => {
      const result = await (p.completedOn ? reopenProject(p.id) : completeProject(p.id));
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-2 py-3 ${p.completedOn ? "opacity-75" : ""}`}>
      <ColorDot color={p.color} className="size-2.5" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{p.name}</p>
        <p className="text-xs text-muted-foreground">
          {[
            p.completedOn ? `concluída em ${formatIsoDate(p.completedOn)}` : span(summary.first, summary.last),
            summary.count === 0 ? "nenhuma transação" : `${summary.count} ${summary.count === 1 ? "transação" : "transações"}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {rule && (
          <p className="mt-1 inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs text-soft">
            <span className="shrink-0">sugere quando {rule.matchType === "regex" ? "casa com" : "contém"}</span>
            <code className="truncate font-mono text-[11.5px]">{rule.pattern}</code>
            <span className="shrink-0 text-muted-foreground">
              {rule.direction && `· ${DIRECTION_LABEL[rule.direction]} `}· desde {formatShortDate(rule.since)}
            </span>
          </p>
        )}
      </div>
      {summary.count > 0 && (
        <div className="flex gap-5 text-right text-sm tabular-nums">
          <Amount label="Entrou" value={summary.income} className={summary.income > 0 ? "text-positive" : ""} />
          <Amount label="Saiu" value={-summary.expense} />
          <Amount label="Resultado" value={summary.net} className="w-28 font-medium" signed />
        </div>
      )}
      <div className="flex w-full items-center gap-3 sm:w-auto">
        {summary.count > 0 && (
          <Link href={transactionsHref(p.id, summary.first, summary.last)} className="text-xs text-primary hover:underline">
            Ver transações ›
          </Link>
        )}
        {error && <span className="text-xs text-destructive">{error}</span>}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Ações da tag ${p.name}`}
            disabled={pending}
            className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <MoreHorizontal className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onSelect={() => setDialog("edit")}>Editar</DropdownMenuItem>
            {!p.completedOn && (
              <DropdownMenuItem onSelect={() => setDialog("rule")}>{rule ? "Padrão" : "Criar padrão"}</DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={toggleCompleted}>{p.completedOn ? "Reabrir" : "Concluir"}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={confirmDelete}>
              Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ProjectDialog project={p} open={dialog === "edit"} onOpenChange={setOpen("edit")} />
      {!p.completedOn && (
        <ProjectRuleDialog projectId={p.id} rule={rule} today={today} open={dialog === "rule"} onOpenChange={setOpen("rule")} />
      )}
    </li>
  );
}

function Amount({ label, value, className = "", signed = false }: { label: string; value: number; className?: string; signed?: boolean }) {
  return (
    <span className={className}>
      <span className="block text-[11px] font-normal text-muted-foreground">{label}</span>
      {signed && value > 0 ? "+" : ""}
      {formatBRL(value)}
    </span>
  );
}
