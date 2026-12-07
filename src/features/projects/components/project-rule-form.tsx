"use client";

import { useState, useTransition, type ReactNode } from "react";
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
import { useActionForm } from "@/lib/use-action-form";
import { removeProjectRule, saveProjectRule } from "../actions";
import type { ProjectRuleView } from "../queries";
import { projectRuleSchema } from "../schema";

type Props = {
  projectId: string;
  rule: ProjectRuleView | null;
  today: string;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** Revisão rule: matching transactions without a project are asked about, never assigned. */
export function ProjectRuleDialog({ projectId, rule, today, trigger, open: controlled, onOpenChange }: Props) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Regra da tag</DialogTitle>
          <DialogDescription>
            Transações sem tag que casarem com o padrão aparecem em A revisar, no Início, para você confirmar. Nada é marcado sozinho.
          </DialogDescription>
        </DialogHeader>
        {open && <ProjectRuleForm projectId={projectId} rule={rule} today={today} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ProjectRuleForm({ projectId, rule, today, onDone }: Omit<Props, "trigger"> & { onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: projectRuleSchema,
    defaultValues: {
      matchType: rule?.matchType ?? "contains",
      pattern: rule?.pattern ?? "",
      direction: rule ? (rule.direction ?? "any") : "in",
      since: rule?.since ?? today,
    },
    action: (values) => saveProjectRule(projectId, values),
    onSuccess: onDone,
  });
  const [removing, startRemoving] = useTransition();
  const { control } = form;
  const rootError = form.formState.errors.root?.message;

  function remove() {
    startRemoving(async () => {
      const result = await removeProjectRule(projectId);
      if (result.ok) onDone();
      else form.setError("root", { message: result.message ?? "Não foi possível remover" });
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup className="gap-4">
        <div className="grid grid-cols-[8rem_1fr] gap-3">
          <SelectField
            control={control}
            name="matchType"
            label="Tipo"
            options={[
              { value: "contains", label: "Contém" },
              { value: "regex", label: "Regex" },
            ]}
          />
          <TextField control={control} name="pattern" label="Padrão" maxLength={200} placeholder="RECEBIDA - FULANO" className="font-mono" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <SelectField
            control={control}
            name="direction"
            label="Sentido"
            options={[
              { value: "in", label: "Só entradas" },
              { value: "out", label: "Só saídas" },
              { value: "any", label: "Ambos" },
            ]}
          />
          <TextField control={control} name="since" label="A partir de" type="date" />
        </div>
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter className="sm:justify-between">
        {rule ? (
          <Button type="button" variant="ghost" className="text-destructive" disabled={pending || removing} onClick={remove}>
            Remover regra
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending || removing}>
          Salvar regra
        </Button>
      </DialogFooter>
    </form>
  );
}
