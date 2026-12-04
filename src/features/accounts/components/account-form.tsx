"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Controller } from "react-hook-form";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConnectAccount } from "@/features/sync/components/connect-account";
import { formatDateTime } from "@/lib/dates";
import { useActionForm } from "@/lib/use-action-form";
import { deleteAccount, saveAccount } from "../actions";
import type { AccountListItem } from "../queries";
import { accountInputSchema, type AccountType } from "../schema";

const INSTITUTIONS = ["C6 Bank", "Nubank"];
const DEFAULT_COLOR = "#71717a";

type Props = {
  type: AccountType;
  account?: AccountListItem;
  /** Without one, the dialog is opened from outside through `open`/`onOpenChange`. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Create (no `account`) or edit an account or card. Editing also holds the rare actions:
 * the Open Finance connection and deleting. The form mounts fresh each time it opens.
 */
export function AccountDialog({ type, account, trigger, open: controlled, onOpenChange }: Props) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const isCard = type === "credit";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {account ? (isCard ? "Editar cartão" : "Editar conta") : isCard ? "Novo cartão" : "Nova conta"}
          </DialogTitle>
          <DialogDescription>
            {isCard
              ? "Os dias de fechamento e vencimento preenchem as faturas ao importar."
              : "Conta corrente. Para trazer dados do Open Finance, conecte-a depois de criada."}
          </DialogDescription>
        </DialogHeader>
        {open && <AccountForm type={type} account={account} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AccountForm({ type, account, onDone }: { type: AccountType; account?: AccountListItem; onDone: () => void }) {
  const isCard = type === "credit";
  const institutionsId = useId();
  const { form, submit, pending } = useActionForm({
    schema: accountInputSchema,
    defaultValues: {
      type,
      name: account?.name ?? "",
      institution: account?.institution ?? "",
      color: account?.color ?? DEFAULT_COLOR,
      closingDay: account?.closingDay != null ? String(account.closingDay) : "",
      dueDay: account?.dueDay != null ? String(account.dueDay) : "",
    },
    action: (values) => saveAccount(values, account?.id),
    onSuccess: onDone,
  });
  const [deleting, startDelete] = useTransition();
  const confirm = useConfirm();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const rootError = form.formState.errors.root?.message ?? deleteError;
  const hasTransactions = (account?.transactionCount ?? 0) > 0;

  async function remove() {
    if (!account || !(await confirm({ title: `Excluir "${account.name}"?`, action: "Excluir", destructive: true }))) return;
    startDelete(async () => {
      const result = await deleteAccount(account.id);
      if (result.ok) onDone();
      else setDeleteError(result.message ?? "Não deu certo");
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <FieldGroup>
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={field.name}>Nome</FieldLabel>
              <Input
                {...field}
                id={field.name}
                aria-invalid={fieldState.invalid}
                placeholder={isCard ? "Ex.: Cartão Nubank" : "Ex.: Nubank corrente"}
                maxLength={60}
                autoComplete="off"
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="institution"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={field.name}>Instituição</FieldLabel>
              <Input
                {...field}
                id={field.name}
                aria-invalid={fieldState.invalid}
                list={institutionsId}
                placeholder="Ex.: Nubank"
                maxLength={60}
                autoComplete="off"
              />
              <datalist id={institutionsId}>
                {INSTITUTIONS.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {isCard && (
          <div className="grid grid-cols-2 gap-4">
            {(["closingDay", "dueDay"] as const).map((name) => (
              <Controller
                key={name}
                name={name}
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={field.name}>{name === "closingDay" ? "Fechamento (dia)" : "Vencimento (dia)"}</FieldLabel>
                    <Input
                      {...field}
                      value={field.value ?? ""}
                      id={field.name}
                      type="number"
                      min={1}
                      max={31}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            ))}
          </div>
        )}
        <Controller
          name="color"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={field.name}>Cor</FieldLabel>
              <Input {...field} id={field.name} type="color" aria-invalid={fieldState.invalid} className="w-16 cursor-pointer p-1" />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
      </FieldGroup>
      {account && (
        <div className="space-y-2 border-t border-divider pt-4 text-sm">
          <p className="font-medium">Open Finance</p>
          <p className="text-muted-foreground">
            {account.source === "pluggy"
              ? `Conectada. Banco lido pelo Meu Pluggy ${account.providerUpdatedAt ? `em ${formatDateTime(account.providerUpdatedAt)}` : "na próxima sincronização"}.`
              : "Manual: os dados chegam por importação de arquivo."}
          </p>
          <ConnectAccount accountId={account.id} accountType={account.type} connected={account.source === "pluggy"} />
        </div>
      )}
      {rootError && <FieldError>{rootError}</FieldError>}
      <DialogFooter className="sm:justify-between">
        {account ? (
          <Button
            type="button"
            variant="ghost"
            onClick={remove}
            disabled={deleting || pending || hasTransactions}
            title={hasTransactions ? "Não é possível excluir porque há transações" : undefined}
            className="text-destructive"
          >
            Excluir
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending || deleting}>
          {account ? "Salvar" : isCard ? "Criar cartão" : "Criar conta"}
        </Button>
      </DialogFooter>
    </form>
  );
}
