"use client";

import { useState, type ReactNode } from "react";
import { TextField } from "@/components/form-fields";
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
import { useActionForm } from "@/lib/use-action-form";
import { saveProject } from "../actions";
import type { ProjectOption } from "../queries";
import { projectInputSchema } from "../schema";

const DEFAULT_COLOR = "#94a3b8";

type Props = { project?: ProjectOption; trigger: ReactNode };

/** Create (no `project`) or edit a project. The form mounts fresh each time it opens. */
export function ProjectDialog({ project, trigger }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{project ? "Editar projeto" : "Novo projeto"}</DialogTitle>
          <DialogDescription>
            Agrupa transações de qualquer categoria, como um trabalho extra ou uma viagem. Para juntar dinheiro para ele,
            crie uma reserva ligada ao projeto em Reservas.
          </DialogDescription>
        </DialogHeader>
        {open && <ProjectForm project={project} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ProjectForm({ project, onDone }: { project?: ProjectOption; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: projectInputSchema,
    defaultValues: {
      name: project?.name ?? "",
      color: project?.color ?? DEFAULT_COLOR,
    },
    action: (values) => saveProject(values, project?.id),
    onSuccess: onDone,
  });
  const rootError = form.formState.errors.root?.message;

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup>
        <TextField control={form.control} name="name" label="Nome" maxLength={40} />
        <TextField control={form.control} name="color" label="Cor" type="color" className="w-16 cursor-pointer p-1" />
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {project ? "Salvar" : "Criar projeto"}
        </Button>
      </DialogFooter>
    </form>
  );
}
