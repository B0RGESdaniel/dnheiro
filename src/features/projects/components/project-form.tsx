"use client";

import { useState, type ReactNode } from "react";
import { ColorField, TextField } from "@/components/form-fields";
import { FormFooter } from "@/components/form-footer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { DEFAULT_COLOR } from "@/lib/palette";
import { useActionForm } from "@/lib/use-action-form";
import { saveProject } from "../actions";
import type { ProjectOption } from "../queries";
import { projectInputSchema } from "../schema";


type Props = { project?: ProjectOption; trigger?: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void };

/** Create (no `project`) or edit a project. The form mounts fresh each time it opens. */
export function ProjectDialog({ project, trigger, open: controlled, onOpenChange }: Props) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{project ? "Editar tag" : "Nova tag"}</DialogTitle>
          <DialogDescription>
            Junta transações de qualquer categoria, como um trabalho extra ou uma viagem. Não mexe no Orçamento.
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
        <ColorField control={form.control} name="color" />
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <FormFooter>
        <Button type="submit" disabled={pending}>
          {project ? "Salvar" : "Criar tag"}
        </Button>
      </FormFooter>
    </form>
  );
}
