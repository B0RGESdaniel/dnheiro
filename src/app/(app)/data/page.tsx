import Link from "next/link";
import { Suspense } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { ImportForm } from "@/features/import/components/import-form";
import { SyncPanel } from "@/features/sync/components/sync-panel";
import { requireSession } from "@/lib/session";

export default function DataPage() {
  return (
    <div className="space-y-12">
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold">Sincronizar e importar</h1>
        <SyncPanel />
      </section>
      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Importar arquivo</h2>
          <p className="text-sm text-zinc-500">
            Extratos e faturas do C6 e do Nubank (CSV) ou qualquer OFX. Reimportar o mesmo arquivo não duplica nada.
          </p>
        </div>
        <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
          <ImportFormLoader />
        </Suspense>
      </section>
    </div>
  );
}

async function ImportFormLoader() {
  await requireSession();
  const all = await listAccounts();
  const accounts = all.filter((a) => a.source === "manual");
  if (all.length > 0 && accounts.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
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
      <p className="text-sm text-zinc-600">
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
