"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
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
  isDefault: boolean;
};

const DEFAULT_COLOR = "#0ea5e9";

/** Create (no `fund`) or edit a holding's motivo. The form mounts fresh each time it opens. */
export function FundDialog({ fund, trigger }: { fund?: EditableFund; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{fund ? fund.name : "Novo motivo"}</DialogTitle>
          <DialogDescription>
            Por que o dinheiro está aplicado. Com meta e prazo, o Orçamento mostra quanto falta por mês; só com meta, o progresso; sem meta, o
            saldo e quanto rendeu.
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
    },
    action: (values) => saveFund(values, fund?.id),
    onSuccess: onDone,
  });
  const [deleting, startDelete] = useTransition();
  const confirm = useConfirm();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const rootError = form.formState.errors.root?.message ?? deleteError;

  async function remove() {
    if (!fund || !(await confirm({ title: `Excluir o motivo "${fund.name}"?`, description: "As aplicações dele passam para o motivo padrão.", action: "Excluir", destructive: true }))) return;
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
          <TextField control={form.control} name="targetAmount" label="Meta (R$, opcional)" inputMode="decimal" />
          <TextField control={form.control} name="targetMonth" label="Prazo (opcional)" type="month" />
        </div>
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
          {fund ? "Salvar" : "Criar motivo"}
        </Button>
      </DialogFooter>
    </form>
  );
}
