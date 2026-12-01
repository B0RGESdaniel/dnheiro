import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ColorDot } from "@/components/color-dot";
import { listAccounts } from "@/features/accounts/queries";
import { ImportForm } from "@/features/import/components/import-form";
import { SyncPanel } from "@/features/sync/components/sync-panel";
import { formatDateTime } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export default function DataPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Sincronizar e importar" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SyncPanel>
          <Suspense fallback={null}>
            <BankReads />
          </Suspense>
        </SyncPanel>
        <section aria-label="Importar arquivo" className="card">
          <h2 className="text-[13px] font-medium text-soft">Importar arquivo</h2>
          <p className="mt-1.5 mb-4 text-[13px] text-muted-foreground">
            Extratos e faturas do C6 e do Nubank (CSV) ou qualquer OFX. Reimportar o mesmo arquivo não duplica nada.
          </p>
          <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
            <ImportFormLoader />
          </Suspense>
        </section>
      </div>
    </div>
  );
}

/** When Meu Pluggy last read each bank: syncing never brings anything newer than that. */
async function BankReads() {
  await requireSession();
  const connected = (await listAccounts()).filter((a) => a.source === "pluggy");
  const banks = new Map<string, { color: string; names: string[]; read: Date | null }>();
  for (const a of connected) {
    const bank = banks.get(a.institution) ?? { color: a.color, names: [], read: null };
    bank.names.push(a.name);
    if (a.providerUpdatedAt && (!bank.read || a.providerUpdatedAt > bank.read)) bank.read = a.providerUpdatedAt;
    banks.set(a.institution, bank);
  }
  if (banks.size === 0) return null;
  return (
    <ul className="divide-y divide-divider">
      {[...banks].map(([institution, bank]) => (
        <li key={institution} className="flex items-center gap-3 py-2.5">
          <ColorDot color={bank.color} className="size-2" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{institution}</span>
            <span className="block truncate text-xs text-muted-foreground">{bank.names.join(" · ")}</span>
          </span>
          <span className="text-right text-xs text-muted-foreground">
            <b className="block text-[13px] font-medium text-foreground tabular-nums">
              {bank.read ? formatDateTime(bank.read) : "—"}
            </b>
            última leitura do banco
          </span>
        </li>
      ))}
    </ul>
  );
}

async function ImportFormLoader() {
  await requireSession();
  const all = await listAccounts();
  const accounts = all.filter((a) => a.source === "manual");
  if (all.length > 0 && accounts.length === 0) {
    return (
      <p className="text-sm text-soft">
        Todas as contas estão conectadas ao Open Finance e são sincronizadas ao lado. Só conta manual recebe arquivo:
        para importar numa conta conectada, desconecte-a em{" "}
        <Link href="/settings" className="underline">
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
        <Link href="/settings" className="underline">
          Contas e cartões
        </Link>{" "}
        antes de importar.
      </p>
    );
  }
  return <ImportForm accounts={accounts.map(({ id, name, type }) => ({ id, name, type }))} />;
}
