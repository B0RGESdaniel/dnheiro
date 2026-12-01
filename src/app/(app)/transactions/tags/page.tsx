import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ProjectCard } from "@/features/projects/components/project-card";
import { ProjectDialog } from "@/features/projects/components/project-form";
import { listProjects } from "@/features/projects/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export default function TagsPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Tags" />
      <div className="flex flex-wrap items-start gap-3">
        <p className="max-w-prose flex-1 text-sm text-muted-foreground">
          Uma tag junta transações de qualquer categoria (a categoria continua valendo no Orçamento). Serve para ver quanto entrou e saiu
          de um trabalho ou de uma viagem.
        </p>
        <ProjectDialog
          trigger={
            <button type="button" className="btn-primary">
              Nova tag
            </button>
          }
        />
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <ProjectList />
      </Suspense>
    </div>
  );
}

async function ProjectList() {
  await requireSession();
  const projects = await listProjects();
  const today = todayInSaoPaulo();
  const active = projects.filter((p) => !p.completedOn);
  const done = projects.filter((p) => p.completedOn);

  if (projects.length === 0) return <p className="text-sm text-muted-foreground">Nenhuma tag.</p>;
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {active.map((p) => (
          <ProjectCard key={p.id} project={p} today={today} />
        ))}
      </div>
      {done.length > 0 && (
        <details className="space-y-3">
          <summary className="cursor-pointer text-sm font-medium text-soft">Concluídas ({done.length})</summary>
          <div className="mt-3 grid items-start gap-4 lg:grid-cols-2">
            {done.map((p) => (
              <ProjectCard key={p.id} project={p} today={today} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}
