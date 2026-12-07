"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { connectAccount, disconnectAccount, listProviderAccounts, type ProviderAccountOption } from "../actions";
import { Button } from "@/components/ui/button";

type Props = { accountId: string; accountType: "checking" | "credit"; connected: boolean };

export function ConnectAccount({ accountId, accountType, connected }: Props) {
  const [pending, startTransition] = useTransition();
  const [options, setOptions] = useState<ProviderAccountOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

  function open() {
    setError(null);
    startTransition(async () => {
      const result = await listProviderAccounts();
      if (!result.ok) return setError(result.message);
      setOptions(result.accounts.filter((a) => a.type === accountType));
    });
  }

  function connect(externalId: string) {
    startTransition(async () => {
      const result = await connectAccount(accountId, externalId);
      if (!result.ok) return setError(result.message);
      setOptions(null);
    });
  }

  async function disconnect() {
    const confirmed = await confirm({
      title: "Desconectar do Open Finance?",
      description: "O histórico fica; os dados novos passam a vir só de arquivos importados.",
      action: "Desconectar",
      destructive: true,
    });
    if (!confirmed) return;
    startTransition(async () => {
      await disconnectAccount(accountId);
    });
  }

  if (connected) {
    return (
      <Button variant="outline" onClick={disconnect} disabled={pending}>
        Desconectar
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {options === null ? (
        <Button variant="outline" onClick={open} disabled={pending}>
          {pending ? "Buscando…" : "Conectar ao Open Finance"}
        </Button>
      ) : (
        <>
          <select
            aria-label="Conta no Open Finance"
            defaultValue=""
            disabled={pending}
            onChange={(e) => e.target.value && connect(e.target.value)}
            className="input w-auto"
          >
            <option value="" disabled>
              {options.length === 0 ? "Nenhuma conta desse tipo" : "Escolha a conta…"}
            </option>
            {options.map((a) => (
              <option key={a.externalId} value={a.externalId} disabled={a.linkedTo !== null}>
                {a.name}
                {a.name !== a.institution ? ` (${a.institution})` : ""}
                {a.linkedTo ? ` · ligada a ${a.linkedTo}` : ""}
              </option>
            ))}
          </select>
          <Button variant="link" onClick={() => setOptions(null)} className="text-xs font-normal text-muted-foreground underline">
            cancelar
          </Button>
        </>
      )}
      {error && <span className="w-full text-xs text-destructive">{error}</span>}
    </div>
  );
}
