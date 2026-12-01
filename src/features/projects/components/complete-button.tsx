"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { completeProject, reopenProject } from "../actions";
import type { ProjectListItem } from "../queries";

/** "Concluir" or, once completed, "Reabrir". */
export function CompleteButton({ project, className }: { project: ProjectListItem; className?: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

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
          onClick={async () => {
            const planned = project.planned.length;
            const note = planned > 0 ? ` Os ${planned} gastos previstos com a tag continuam no plano.` : "";
            const confirmed = await confirm({
              title: `Concluir "${project.name}"?`,
              description: `Sai dos seletores e das sugestões; as transações continuam com a tag.${note}`,
              action: "Concluir",
            });
            if (confirmed) {
              run(() => completeProject(project.id));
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
