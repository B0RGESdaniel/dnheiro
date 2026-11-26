import Link from "next/link";
import { Suspense } from "react";
import { getBudgetMonth } from "@/features/budget/queries";
import { InvestmentLinks } from "@/features/projects/components/investment-links";
import { ProjectDialog } from "@/features/projects/components/project-form";
import { ProjectRow } from "@/features/projects/components/project-row";
import { listInvestmentChoices, listProjects } from "@/features/projects/queries";
import { currentYearMonth, todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function ProjectsPage() {
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <h1 className="flex-1 text-2xl font-semibold">Projetos</h1>
          <ProjectDialog
            trigger={
              <button type="button" className="btn-primary">
                Novo projeto
              </button>
            }
          />
        </div>
        <p className="text-sm text-zinc-500">
          Uma viagem, um trabalho extra, uma reserva. Agrupam transações de qualquer categoria (a categoria continua
          valendo no mês) e podem ter um pote para juntar um valor, com ou sem prazo.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
        <ProjectList />
      </Suspense>
    </section>
  );
}

async function ProjectList() {
  await requireSession();
  const [projects, investments, budget] = await Promise.all([
    listProjects(),
    listInvestmentChoices(),
    getBudgetMonth(currentYearMonth()),
  ]);
  const today = todayInSaoPaulo();
  const pots = projects.filter((p) => p.pot && !p.archived);
  const asked = pots.reduce((s, p) => s + (p.pot?.pace.perMonth ?? 0), 0);
  const saveTarget = budget.plan.groups.save.target;

  return (
    <div className="space-y-8">
      {pots.length > 0 && (
        <p className={`text-sm tabular-nums ${saveTarget !== null && asked > saveTarget ? "text-red-700" : "text-zinc-600"}`}>
          Guardar: os potes pedem {formatBRL(asked)}/mês
          {saveTarget !== null ? <> · meta do orçamento {formatBRL(saveTarget)}</> : " · sem meta de Guardar no orçamento"}{" "}
          <Link href="/budget" className="text-xs underline">
            ajustar
          </Link>
        </p>
      )}
      {projects.length === 0 ? (
        <p className="text-sm text-zinc-500">Nenhum projeto.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
          {projects.map((project) => (
            <ProjectRow key={project.id} project={project} today={today} />
          ))}
        </ul>
      )}
      {pots.length > 0 && investments.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Caixinhas nos projetos</h2>
          <p className="text-sm text-zinc-500">
            Cada depósito numa caixinha vira um CDB separado, sem o nome da caixinha. Diga de qual pote é cada um; os
            novos aparecem no Inbox.
          </p>
          <InvestmentLinks investments={investments} projects={pots.map(({ id, name, color }) => ({ id, name, color }))} />
        </section>
      )}
    </div>
  );
}
