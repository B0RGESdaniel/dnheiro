import { Suspense } from "react";
import { ProjectForm } from "@/features/projects/components/project-form";
import { ProjectRow } from "@/features/projects/components/project-row";
import { listProjects } from "@/features/projects/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export default function ProjectsPage() {
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Projetos</h1>
        <p className="text-sm text-zinc-500">
          Agrupam transações de qualquer categoria (um trabalho extra, uma viagem). A categoria continua valendo no mês;
          transferências não entram nos totais.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
        <ProjectList />
      </Suspense>
      <ProjectForm />
    </section>
  );
}

async function ProjectList() {
  await requireSession();
  const projects = await listProjects();
  const today = todayInSaoPaulo();
  if (projects.length === 0) return <p className="text-sm text-zinc-500">Nenhum projeto.</p>;
  return (
    <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
      {projects.map((project) => (
        <ProjectRow key={project.id} project={project} today={today} />
      ))}
    </ul>
  );
}
