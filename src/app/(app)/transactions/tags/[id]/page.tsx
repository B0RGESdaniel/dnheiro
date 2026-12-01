import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ProjectCard } from "@/features/projects/components/project-card";
import { getProject } from "@/features/projects/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export default function TagPage({ params }: PageProps<"/transactions/tags/[id]">) {
  return (
    <div className="space-y-4">
      <Link href="/transactions/tags" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden />
        Tags
      </Link>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <Tag params={params} />
      </Suspense>
    </div>
  );
}

async function Tag({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const project = await getProject(id.data);
  if (!project) notFound();
  return <ProjectCard project={project} today={todayInSaoPaulo()} />;
}
