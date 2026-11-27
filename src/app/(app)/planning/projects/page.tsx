import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ProjectDialog } from "@/features/projects/components/project-form";
import { ProjectRow } from "@/features/projects/components/project-row";
import { listProjects } from "@/features/projects/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export default function ProjectsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Projetos"
        description="Uma viagem, um trabalho extra. Agrupam transações de qualquer categoria (a categoria continua valendo no mês). O dinheiro guardado para eles fica em Reservas."
        actions={
          <ProjectDialog
            trigger={
              <button type="button" className="btn-primary">
                Novo projeto
              </button>
            }
          />
        }
      />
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

  return projects.length === 0 ? (
    <p className="text-sm text-muted-foreground">Nenhum projeto.</p>
  ) : (
    <ul className="divide-y divide-divider border-y border-border">
      {projects.map((project) => (
        <ProjectRow key={project.id} project={project} today={today} />
      ))}
    </ul>
  );
}
