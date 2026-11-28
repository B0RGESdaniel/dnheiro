"use client";

import { useState, useTransition } from "react";
import { completeProject, reopenProject } from "../actions";
import type { ProjectListItem } from "../queries";

/** "Concluir" or, once completed, "Reabrir". */
export function CompleteButton({ project, className }: { project: ProjectListItem; className?: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<{ ok: true } | { ok: false; message: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <>
      {project.completedOn ? (
        <button type="button" className={className} disabled={pending} onClick={() => run(() => reopenProject(project.id))}>
          Reabrir
        </button>
      ) : (
        <button
          type="button"
          className={className}
          disabled={pending}
          onClick={() => {
            const planned = project.planned.length;
            const note = planned > 0 ? `\n\nOs ${planned} gastos previstos com a tag continuam no plano.` : "";
            if (confirm(`Concluir "${project.name}"? Sai dos seletores e das sugestões; as transações continuam com a tag.${note}`)) {
              run(() => completeProject(project.id, false));
            }
          }}
        >
          Concluir
        </button>
      )}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </>
  );
}
