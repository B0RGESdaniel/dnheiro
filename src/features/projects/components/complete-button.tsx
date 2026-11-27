"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatBRL } from "@/lib/money";
import { completeProject, reopenProject } from "../actions";
import { reserveOnComplete } from "../items";
import type { ProjectListItem } from "../queries";

/** "Concluir" (asking about a reserve that still holds money) or, once completed, "Reabrir". */
export function CompleteButton({ project }: { project: ProjectListItem }) {
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { reserve } = project;

  function run(action: () => Promise<{ ok: true } | { ok: false; message: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) setAsking(false);
      else setError(result.message);
    });
  }

  if (project.completedOn) {
    return (
      <button type="button" className="btn-secondary" disabled={pending} onClick={() => run(() => reopenProject(project.id))}>
        Reabrir
      </button>
    );
  }

  function start() {
    const decision = reserveOnComplete(reserve);
    if (decision === "ask") return setAsking(true);
    const unpaid = project.items.filter((i) => !i.paid && i.month).length;
    const effects = [
      unpaid > 0 && `${unpaid} ${unpaid === 1 ? "item não pago sai" : "itens não pagos saem"} da previsão.`,
      decision === "archive" && reserve && `A reserva "${reserve.name}" (vazia) é arquivada junto.`,
    ].filter(Boolean);
    if (confirm([`Concluir o projeto "${project.name}"?`, ...effects].join("\n\n"))) {
      run(() => completeProject(project.id, decision === "archive"));
    }
  }

  return (
    <>
      <button type="button" className="btn-secondary" disabled={pending} onClick={start}>
        Concluir
      </button>
      {error && <span className="text-xs text-destructive">{error}</span>}
      {reserve && (
        <Dialog open={asking} onOpenChange={setAsking}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Concluir &quot;{project.name}&quot;</DialogTitle>
              <DialogDescription>
                A reserva &quot;{reserve.name}&quot; ainda tem {formatBRL(reserve.balance)}. O que fazer com ela?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-col">
              <Button disabled={pending} onClick={() => run(() => completeProject(project.id, true))}>
                Arquivar a reserva também
              </Button>
              <p className="text-xs text-muted-foreground">O saldo deixa de estar reservado (os ativos continuam em Investimentos).</p>
              <Button variant="outline" disabled={pending} onClick={() => run(() => completeProject(project.id, false))}>
                Manter a reserva ativa
              </Button>
              {error && <p className="text-sm text-destructive">{error}</p>}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
