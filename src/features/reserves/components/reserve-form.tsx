"use client";

import { useState, type ReactNode } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { saveReserve } from "../actions";
import type { ReserveListItem } from "../queries";
import { reserveInputSchema } from "../schema";

const DEFAULT_COLOR = "#94a3b8";

type ProjectChoice = { id: string; name: string };
type Props = { reserve?: ReserveListItem; projects: ProjectChoice[]; trigger: ReactNode };

/** Create (no `reserve`) or edit a reserve. The form mounts fresh each time it opens. */
export function ReserveDialog({ reserve, projects, trigger }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{reserve ? "Editar reserva" : "Nova reserva"}</DialogTitle>
          <DialogDescription>
            Dinheiro com objetivo. O que há nela é a parte dos ativos alocados mais o que você guarda fora deles.
          </DialogDescription>
        </DialogHeader>
        {open && <ReserveForm reserve={reserve} projects={projects} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ReserveForm({ reserve, projects, onDone }: { reserve?: ReserveListItem; projects: ProjectChoice[]; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: reserveInputSchema,
    defaultValues: {
      name: reserve?.name ?? "",
      color: reserve?.color ?? DEFAULT_COLOR,
      kind: reserve?.kind ?? "goal",
      targetAmount: reserve ? toReais(reserve.targetAmount) : "",
      targetMonth: reserve?.targetMonth ?? "",
      savedManual: reserve?.savedManual ? toReais(reserve.savedManual) : "",
      projectId: reserve?.project?.id ?? "",
    },
    action: (values) => saveReserve(values, reserve?.id),
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;
  // A project already saved by another reserve can't be picked twice (the server says so too).
  const choices = reserve?.project && !projects.some((p) => p.id === reserve.project?.id) ? [reserve.project, ...projects] : projects;

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup>
        <TextField control={form.control} name="name" label="Nome" maxLength={40} />
        <TextField control={form.control} name="color" label="Cor" type="color" className="w-16 cursor-pointer p-1" />
        <SelectField control={form.control} name="kind" label="Tipo">
          <option value="goal">Reserva com meta</option>
          <option value="emergency">Reserva de emergência</option>
        </SelectField>
        <TextField control={form.control} name="targetAmount" label="Meta (R$)" inputMode="decimal" />
        <TextField control={form.control} name="targetMonth" label="Até" type="month" description="Vazio: sem prazo." />
        <TextField control={form.control} name="savedManual" label="Guardado fora dos ativos (R$)" inputMode="decimal" />
        <SelectField
          control={form.control}
          name="projectId"
          label="Projeto"
          description="O que o projeto já gastou conta como juntado: sacar para pagar a viagem não faz a reserva regredir."
        >
          <option value="">Nenhum</option>
          {choices.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {reserve ? "Salvar" : "Criar reserva"}
        </Button>
      </DialogFooter>
    </form>
  );
}
