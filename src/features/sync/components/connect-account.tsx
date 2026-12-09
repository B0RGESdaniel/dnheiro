"use client";

import { Suspense, use, useTransition, useState } from "react";
import { FormFooter } from "@/components/form-footer";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { connectAccount, type ProviderAccountsResult } from "../actions";

type Props = {
  accountId: string;
  accountType: "checking" | "credit";
  /** The Pluggy accounts, requested when "Conectar ao Open Finance" is picked; null keeps the dialog closed. */
  request: Promise<ProviderAccountsResult> | null;
  onClose: () => void;
};

/** "Conectar ao Open Finance": pick the Meu Pluggy account that feeds this one. */
export function ConnectDialog({ accountId, accountType, request, onClose }: Props) {
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Conectar ao Open Finance</DialogTitle>
          <DialogDescription>
            {accountType === "credit" ? "Escolha o cartão" : "Escolha a conta"} do Meu Pluggy. O histórico fica; os dados novos passam a vir da
            sincronização.
          </DialogDescription>
        </DialogHeader>
        {request && (
          <Suspense fallback={<p className="text-sm text-muted-foreground">Buscando…</p>}>
            <ProviderList accountId={accountId} accountType={accountType} request={request} onDone={onClose} />
          </Suspense>
        )}
        <FormFooter onCancel={onClose}>{null}</FormFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProviderList({
  accountId,
  accountType,
  request,
  onDone,
}: Omit<Props, "request" | "onClose"> & { request: Promise<ProviderAccountsResult>; onDone: () => void }) {
  const result = use(request);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!result.ok) return <p className="text-sm text-negative">{result.message}</p>;
  const options = result.accounts.filter((a) => a.type === accountType);
  if (options.length === 0) return <p className="text-sm text-muted-foreground">Nenhuma conta desse tipo no Meu Pluggy.</p>;

  function connect(externalId: string) {
    setError(null);
    startTransition(async () => {
      const res = await connectAccount(accountId, externalId);
      if (res.ok) onDone();
      else setError(res.message);
    });
  }

  return (
    <div className="space-y-2">
      <ul className="-mx-2">
        {options.map((a) => (
          <li key={a.externalId}>
            <button
              type="button"
              disabled={pending || a.linkedTo !== null}
              onClick={() => connect(a.externalId)}
              className="flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
            >
              <span className="truncate">
                {a.name}
                {a.name !== a.institution && <span className="text-muted-foreground"> · {a.institution}</span>}
              </span>
              {a.linkedTo && <span className="shrink-0 text-xs text-muted-foreground">ligada a {a.linkedTo}</span>}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-negative">{error}</p>}
    </div>
  );
}
