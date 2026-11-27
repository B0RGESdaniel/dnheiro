import { Suspense } from "react";
import { ProjectDialog } from "@/features/projects/components/project-form";
import { ProjectRow } from "@/features/projects/components/project-row";
import { listProjects } from "@/features/projects/queries";
import { todayInSaoPaulo } from "@/lib/dates";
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
        <p className="text-sm text-muted-foreground">
          Uma viagem, um trabalho extra. Agrupam transações de qualquer categoria (a categoria continua valendo no mês).
          O dinheiro guardado para eles fica em Reservas.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <ProjectList />
      </Suspense>
    </section>
  );
}

async function ProjectList() {
  await requireSession();
  const projects = await listProjects();
  const today = todayInSaoPaulo();

  return projects.length === 0 ? (
    <p className="text-sm text-muted-foreground">Nenhum projeto.</p>
  ) : (
    <ul className="divide-y divide-border border-y border-border">
      {projects.map((project) => (
        <ProjectRow key={project.id} project={project} today={today} />
      ))}
    </ul>
  );
}
