"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { DangerButton, FormFooter } from "@/components/form-footer";
import { SelectField, TextField } from "@/components/form-fields";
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

  const confirm = useConfirm();

  async function remove() {
    if (
      !(await confirm({
        title: "Excluir a regra da tag?",
        description: "As transações já marcadas continuam com a tag; só param as sugestões em A revisar.",
        action: "Excluir",
        destructive: true,
      }))
    )
      return;
    startRemoving(async () => {
      const result = await removeProjectRule(projectId);
      if (result.ok) onDone();
      else form.setError("root", { message: result.message ?? "Não foi possível excluir" });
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
      <FormFooter
        danger={
          rule && (
            <DangerButton disabled={pending || removing} onClick={remove}>
              Excluir regra
            </DangerButton>
          )
        }
      >
        <Button type="submit" disabled={pending || removing}>
          Salvar regra
        </Button>
      </FormFooter>
    </form>
  );
}
