import { Suspense } from "react";
import { AccountDialog } from "@/features/accounts/components/account-form";
import { AccountRow } from "@/features/accounts/components/account-row";
import { listAccounts } from "@/features/accounts/queries";
import type { AccountType } from "@/features/accounts/schema";
import { requireSession } from "@/lib/session";

const SECTIONS: { type: AccountType; title: string; addLabel: string; empty: string }[] = [
  { type: "checking", title: "Contas", addLabel: "Nova conta", empty: "Nenhuma conta cadastrada." },
  { type: "credit", title: "Cartões", addLabel: "Novo cartão", empty: "Nenhum cartão cadastrado." },
];

export default function AccountsPage() {
  return (
    <div className="space-y-12">
      {SECTIONS.map((section) => (
        <section key={section.type} className="space-y-4">
          <div className="flex items-center gap-3">
            <h1 className="flex-1 text-2xl font-semibold">{section.title}</h1>
            <AccountDialog
              type={section.type}
              trigger={
                <button type="button" className="btn-primary">
                  {section.addLabel}
                </button>
              }
            />
          </div>
          <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
            <AccountList type={section.type} empty={section.empty} />
          </Suspense>
        </section>
      ))}
    </div>
  );
}

async function AccountList({ type, empty }: { type: AccountType; empty: string }) {
  await requireSession();
  const accounts = (await listAccounts()).filter((a) => a.type === type);

  if (accounts.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-border border-y border-border">
      {accounts.map((account) => (
        <AccountRow key={account.id} account={account} />
      ))}
    </ul>
  );
}
