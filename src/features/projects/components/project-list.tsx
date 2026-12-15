"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { ColorDot } from "@/components/color-dot";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { MoreButton } from "@/components/more-button";
import { addDays, monthRange, type IsoDate, type YearMonth } from "@/lib/dates";
import { completeProject, deleteProject, reopenProject } from "../actions";
import type { ProjectListItem } from "../queries";
import type { ProjectFormState } from "../schema";
import { ProjectDialog } from "./project-form";
import { ProjectRuleDialog } from "./project-rule-form";
import { Money } from "@/features/privacy/components/money";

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
        : "Nenhuma transação tem a tag.";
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
        title: `Concluir a tag "${p.name}"?`,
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
    // On the phone a grid: the name with its menu on the first line, the amounts under the name.
    <li className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 sm:flex sm:flex-wrap sm:gap-x-4 ${p.completedOn ? "opacity-75" : ""}`}>
      <ColorDot color={p.color} className="size-2.5" />
      <div className="min-w-0 flex-1 sm:max-w-md">
        <p className="truncate font-medium">{p.name}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {rule && "com padrão · "}
          {summary.count === 0 ? (
            "nenhuma transação"
          ) : (
            <Link href={transactionsHref(p.id, summary.first, summary.last)} className="whitespace-nowrap text-primary hover:underline">
              {summary.count} {summary.count === 1 ? "transação" : "transações"} ›
            </Link>
          )}
        </p>
      </div>
      {summary.count > 0 && (
        <div className="flex gap-5 text-right text-sm tabular-nums max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-2 max-sm:justify-between">
          <Amount label="Entrou" value={summary.income} className={summary.income > 0 ? "text-positive" : ""} />
          <Amount label="Saiu" value={-summary.expense} />
          <Amount label="Resultado" value={summary.net} className="w-28 font-medium" signed />
        </div>
      )}
      <div className="flex items-center gap-3 max-sm:col-start-3 max-sm:row-start-1 sm:ml-auto">
        {error && <span className="text-xs text-negative">{error}</span>}
        <DropdownMenu>
          <span className="ml-auto">
            <MoreButton disabled={pending} label={`Ações da tag ${p.name}`} />
          </span>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuItem onSelect={() => setDialog("edit")}>Editar</DropdownMenuItem>
            {!p.completedOn && (
              <DropdownMenuItem onSelect={() => setDialog("rule")}>{rule ? "Editar regra" : "Nova regra"}</DropdownMenuItem>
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
      <span className="block text-xs font-normal text-muted-foreground">{label}</span>
      {signed && value > 0 ? "+" : ""}
      <Money cents={value} />
    </span>
  );
}
