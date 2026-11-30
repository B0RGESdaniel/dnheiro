"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useWatch } from "react-hook-form";
import { TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { toReais } from "@/lib/money";
import { useActionForm } from "@/lib/use-action-form";
import { deleteFund, saveFund } from "../actions";
import { fundInputSchema } from "../schema";

export type EditableFund = {
  id: string;
  name: string;
  color: string;
  targetAmount: number | null;
  targetMonth: string | null;
  monthlyAmount: number;
  isDefault: boolean;
};

const DEFAULT_COLOR = "#0ea5e9";

/** Create (no `fund`) or edit a fund. The form mounts fresh each time it opens. */
export function FundDialog({ fund, trigger }: { fund?: EditableFund; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{fund ? "Editar fundo" : "Novo fundo"}</DialogTitle>
          <DialogDescription>
            Dinheiro com um motivo. Com alvo e prazo, o valor por mês é calculado; sem prazo, você define quanto guardar por mês.
          </DialogDescription>
        </DialogHeader>
        {open && <FundForm fund={fund} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function FundForm({ fund, onDone }: { fund?: EditableFund; onDone: () => void }) {
  const { form, submit, pending } = useActionForm({
    schema: fundInputSchema,
    defaultValues: {
      name: fund?.name ?? "",
      color: fund?.color ?? DEFAULT_COLOR,
      targetAmount: fund?.targetAmount ? toReais(fund.targetAmount) : "",
      targetMonth: fund?.targetMonth ?? "",
      monthlyAmount: fund?.monthlyAmount ? toReais(fund.monthlyAmount) : "",
    },
    action: (values) => saveFund(values, fund?.id),
    onSuccess: onDone,
  });
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const rootError = form.formState.errors.root?.message ?? deleteError;
  const targetMonth = useWatch({ control: form.control, name: "targetMonth" });

  function remove() {
    if (!fund || !window.confirm(`Excluir o fundo "${fund.name}"? Os ativos dele ficam sem fundo e voltam para as Pendências.`)) return;
    startDelete(async () => {
      const result = await deleteFund(fund.id);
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
        <div className="grid grid-cols-2 gap-3">
          <TextField control={form.control} name="targetAmount" label="Alvo (R$, opcional)" inputMode="decimal" />
          <TextField control={form.control} name="targetMonth" label="Prazo (opcional)" type="month" />
        </div>
        {targetMonth ? (
          <p className="text-sm text-muted-foreground">Por mês: calculado a cada mês, o que falta até o alvo dividido pelos meses até o prazo.</p>
        ) : (
          <TextField control={form.control} name="monthlyAmount" label="Guardar por mês (R$)" inputMode="decimal" placeholder="0,00" />
        )}
      </FieldGroup>
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter className="sm:justify-between">
        {fund && !fund.isDefault ? (
          <Button type="button" variant="ghost" onClick={remove} disabled={deleting || pending} className="text-destructive">
            Excluir
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending || deleting}>
          {fund ? "Salvar" : "Criar fundo"}
        </Button>
      </DialogFooter>
    </form>
  );
}
