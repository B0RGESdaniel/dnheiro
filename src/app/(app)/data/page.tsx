import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listAccounts } from "@/features/accounts/queries";
import { ImportForm } from "@/features/import/components/import-form";
import { SyncPanel } from "@/features/sync/components/sync-panel";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatDateTime } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export default function DataPage() {
  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <PageHeader title="Sincronizar e importar" />
        <SyncPanel />
        <Suspense fallback={null}>
          <ConnectedAccounts />
        </Suspense>
      </section>
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Importar arquivo</h2>
          <p className="max-w-prose text-sm text-muted-foreground">
            Extratos e faturas do C6 e do Nubank (CSV) ou qualquer OFX. Reimportar o mesmo arquivo não duplica nada.
          </p>
        </div>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
          <ImportFormLoader />
        </Suspense>
      </section>
    </div>
  );
}

/** When Meu Pluggy last read each bank: syncing never brings anything newer than that. */
async function ConnectedAccounts() {
  await requireSession();
  const connected = (await listAccounts()).filter((a) => a.source === "pluggy");
  if (connected.length === 0) return null;
  return (
    <div className="space-y-1">
      <h2 className="text-sm font-medium text-muted-foreground">Última leitura do banco pelo Meu Pluggy</h2>
      <ul className="space-y-1 text-sm sm:max-w-md">
        {connected.map((a) => (
          <li key={a.id} className="flex items-baseline gap-3">
            <AccountName name={a.name} color={a.color} className="flex-1" />
            <span className="text-muted-foreground">
              {a.providerUpdatedAt ? formatDateTime(a.providerUpdatedAt) : "após a próxima sincronização"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

async function ImportFormLoader() {
  await requireSession();
  const all = await listAccounts();
  const accounts = all.filter((a) => a.source === "manual");
  if (all.length > 0 && accounts.length === 0) {
    return (
      <p className="text-sm text-soft">
        Todas as contas estão conectadas ao Open Finance e são sincronizadas acima. Para importar arquivos,
        desconecte a conta em{" "}
        <Link href="/accounts" className="underline">
          Contas e cartões
        </Link>
        .
      </p>
    );
  }
  if (accounts.length === 0) {
    return (
      <p className="text-sm text-soft">
        Cadastre uma conta ou cartão em{" "}
        <Link href="/accounts" className="underline">
          Contas e cartões
        </Link>{" "}
        antes de importar.
      </p>
    );
  }
  return <ImportForm accounts={accounts.map(({ id, name, type }) => ({ id, name, type }))} />;
}
