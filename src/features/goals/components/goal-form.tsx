"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { deleteGoal, saveGoal } from "../actions";
import type { ProgressMode } from "../goals";
import { goalInputSchema } from "../schema";

export type EditableGoal = {
  id: string;
  name: string;
  color: string;
  targetAmount: number;
  targetMonth: string | null;
  progressMode: ProgressMode;
  monthlyAmount: number | null;
};

const DEFAULT_COLOR = "#0ea5e9";

/** Create (no `goal`) or edit a goal. The form mounts fresh each time it opens. */
export function GoalDialog({ goal, trigger }: { goal?: EditableGoal; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{goal ? goal.name : "Nova meta"}</DialogTitle>
          <DialogDescription>
            Com data final, o app diz quanto guardar por mês. Com aporte mensal, você diz quanto guarda e o app mostra quando chega.
          </DialogDescription>
        </DialogHeader>
        {open && <GoalForm goal={goal} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function GoalForm({ goal, onDone }: { goal?: EditableGoal; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: goalInputSchema,
    defaultValues: {
      name: goal?.name ?? "",
      color: goal?.color ?? DEFAULT_COLOR,
      targetAmount: goal ? toReais(goal.targetAmount) : "",
      progressMode: goal?.progressMode ?? "target_date",
      targetMonth: goal?.targetMonth ?? "",
      monthlyAmount: goal?.monthlyAmount ? toReais(goal.monthlyAmount) : "",
    },
    action: (values) => saveGoal(values, goal?.id),
    onSuccess: onDone,
  });
  const mode = form.watch("progressMode");
  const [deleting, startDelete] = useTransition();
  const confirm = useConfirm();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const rootError = form.formState.errors.root?.message ?? deleteError;

  async function remove() {
    if (!goal) return;
    const confirmed = await confirm({
      title: `Excluir a meta "${goal.name}"?`,
      description: "As alocações saem (as aplicações continuam) e os gastos pagos por ela voltam ao orçamento.",
      action: "Excluir",
      destructive: true,
    });
    if (!confirmed) return;
    startDelete(async () => {
      const result = await deleteGoal(goal.id);
      if (result.ok) onDone();
      else setDeleteError(result.message ?? "Não deu certo");
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <TextField control={form.control} name="name" label="Nome" maxLength={40} />
          <TextField control={form.control} name="color" label="Cor" type="color" className="w-16 cursor-pointer p-1" />
        </div>
        <TextField control={form.control} name="targetAmount" label="Valor (R$)" inputMode="decimal" />
        <SelectField control={form.control} name="progressMode" label="Como acompanhar">
          <option value="target_date">Até uma data final</option>
          <option value="monthly">Com um aporte mensal</option>
        </SelectField>
        {mode === "monthly" ? (
          <div className="grid grid-cols-2 gap-3">
            <TextField control={form.control} name="monthlyAmount" label="Aporte por mês (R$)" inputMode="decimal" />
            <TextField control={form.control} name="targetMonth" label="Data final (opcional)" type="month" />
          </div>
        ) : (
          <TextField control={form.control} name="targetMonth" label="Data final" type="month" />
        )}
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter className="sm:justify-between">
        {goal ? (
          <Button type="button" variant="ghost" onClick={remove} disabled={deleting || pending} className="text-destructive">
            Excluir
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending || deleting}>
          {goal ? "Salvar" : "Criar meta"}
        </Button>
      </DialogFooter>
    </form>
  );
}
