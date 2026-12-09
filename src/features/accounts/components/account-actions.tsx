"use client";

import { useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { MoreButton } from "@/components/more-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { disconnectAccount, listProviderAccounts, type ProviderAccountsResult } from "@/features/sync/actions";
import { ConnectDialog } from "@/features/sync/components/connect-account";
import { useRun } from "@/lib/use-run";
import { deleteAccount } from "../actions";
import { AccountDialog } from "./account-form";

type Props = Parameters<typeof AccountDialog>[0];

/** The account or card panel's "⋯": Editar, the Open Finance connection, Excluir. */
export function AccountActions({ type, account }: { type: Props["type"]; account: NonNullable<Props["account"]> }) {
  const [editing, setEditing] = useState(false);
  const [providers, setProviders] = useState<Promise<ProviderAccountsResult> | null>(null);
  const { pending, error, run } = useRun();
  const confirm = useConfirm();
  const kind = type === "credit" ? "o cartão" : "a conta";
  const connected = account.source === "pluggy";
  const hasTransactions = account.transactionCount > 0;

  async function disconnect() {
    const ok = await confirm({
      title: `Desconectar ${kind} "${account.name}" do Open Finance?`,
      description: "O histórico fica; os dados novos passam a vir só de arquivos importados.",
      action: "Desconectar",
      destructive: true,
    });
    if (ok) run(() => disconnectAccount(account.id));
  }

  async function remove() {
    const ok = await confirm({
      title: `Excluir ${kind} "${account.name}"?`,
      description: `${type === "credit" ? "O cartão" : "A conta"} sai do menu lateral e dos saldos. Não dá para desfazer.`,
      action: "Excluir",
      destructive: true,
    });
    if (ok) run(() => deleteAccount(account.id));
  }

  return (
    <>
      {error && <span className="truncate text-xs text-negative">{error}</span>}
      <DropdownMenu>
        <MoreButton disabled={pending} />
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onSelect={() => setEditing(true)}>Editar</DropdownMenuItem>
          {connected ? (
            <DropdownMenuItem onSelect={disconnect}>Desconectar do Open Finance</DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => setProviders(listProviderAccounts())}>Conectar ao Open Finance</DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" disabled={hasTransactions} onSelect={remove} className="flex-col items-start gap-0">
            Excluir
            {hasTransactions && <span className="text-xs text-muted-foreground">Tem transações, não dá para excluir</span>}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AccountDialog type={type} account={account} open={editing} onOpenChange={setEditing} />
      <ConnectDialog accountId={account.id} accountType={type} request={providers} onClose={() => setProviders(null)} />
    </>
  );
}
