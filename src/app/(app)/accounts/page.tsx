import { Suspense } from "react";
import { AccountForm } from "@/features/accounts/components/account-form";
import { AccountRow } from "@/features/accounts/components/account-row";
import { listAccounts } from "@/features/accounts/queries";
import type { AccountType } from "@/features/accounts/schema";
import { SyncPanel } from "@/features/sync/components/sync-panel";
import { requireSession } from "@/lib/session";

const SECTIONS: { type: AccountType; title: string; addLabel: string; empty: string }[] = [
  { type: "checking", title: "Contas", addLabel: "Nova conta", empty: "Nenhuma conta cadastrada." },
  { type: "credit", title: "Cartões", addLabel: "Novo cartão", empty: "Nenhum cartão cadastrado." },
];

export default function AccountsPage() {
  return (
    <div className="space-y-12">
      <SyncPanel />
      {SECTIONS.map((section) => (
        <section key={section.type} className="space-y-4">
          <h1 className="text-2xl font-semibold">{section.title}</h1>
          <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
            <AccountList type={section.type} empty={section.empty} />
          </Suspense>
          <div className="space-y-2">
            <h2 className="text-sm font-medium text-zinc-500">{section.addLabel}</h2>
            <AccountForm type={section.type} />
          </div>
        </section>
      ))}
    </div>
  );
}

async function AccountList({ type, empty }: { type: AccountType; empty: string }) {
  await requireSession();
  const accounts = (await listAccounts()).filter((a) => a.type === type);

  if (accounts.length === 0) return <p className="text-sm text-zinc-500">{empty}</p>;
  return (
    <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
      {accounts.map((account) => (
        <AccountRow key={account.id} account={account} />
      ))}
    </ul>
  );
}
