import { Suspense, type ReactNode } from "react";
import { signOut } from "@/auth";
import { ColorDot } from "@/components/color-dot";
import { PageHeader } from "@/components/page-header";
import { ThemeToggle } from "@/components/theme-toggle";
import { AccountDialog } from "@/features/accounts/components/account-form";
import { CheckingRow } from "@/features/accounts/components/checking-row";
import { CreditCardTile } from "@/features/accounts/components/credit-card-tile";
import { listAccounts } from "@/features/accounts/queries";
import type { AccountType } from "@/features/accounts/schema";
import { upcomingCycles } from "@/features/bills/cycles";
import { ImportForm } from "@/features/import/components/import-form";
import { listCardOverviews } from "@/features/accounts/overview-queries";
import { ProjectDialog } from "@/features/projects/components/project-form";
import { ProjectList } from "@/features/projects/components/project-list";
import { listProjects } from "@/features/projects/queries";
import { SyncPanel } from "@/features/sync/components/sync-panel";
import { addDays, formatDateTime, todayInSaoPaulo } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Ajustes" />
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
          <Suspense fallback={<Loading />}>
            <ImportFormLoader />
          </Suspense>
        </section>
      </div>
      <Section title="Contas" type="checking" addLabel="+ Nova conta">
        <Suspense fallback={<Loading />}>
          <CheckingList />
        </Suspense>
      </Section>
      <Section title="Cartões" type="credit" addLabel="+ Novo cartão">
        <Suspense fallback={<Loading />}>
          <CardWallet />
        </Suspense>
      </Section>
      <section aria-label="Tags" className="card">
        <h2 className="flex items-center justify-between gap-3 text-[13px] font-medium text-soft">
          Tags
          <ProjectDialog
            trigger={
              <button type="button" className="btn-secondary px-2.5 py-1 text-xs">
                + Nova tag
              </button>
            }
          />
        </h2>
        <p className="mt-1 max-w-prose text-[13px] text-muted-foreground">
          Juntam transações de um assunto (um trabalho, uma viagem), de qualquer categoria. Não mudam o orçamento.
        </p>
        <Suspense fallback={<Loading />}>
          <Tags />
        </Suspense>
      </section>
      <section aria-label="Sessão" className="card flex flex-wrap items-center justify-between gap-3 py-3.5">
        <Suspense fallback={<span />}>
          <SignedIn />
        </Suspense>
        <span className="flex gap-2">
          <ThemeToggle />
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button type="submit" className="btn-secondary px-2.5 py-1 text-xs">
              Sair
            </button>
          </form>
        </span>
      </section>
    </div>
  );
}

async function SignedIn() {
  const session = await requireSession();
  return <span className="text-[13px] text-muted-foreground">{session.user?.email}</span>;
}

function Section({ title, type, addLabel, children }: { title: string; type: AccountType; addLabel: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="card">
      <h2 className="flex items-center justify-between gap-3 text-[13px] font-medium text-soft">
        {title}
        <AccountDialog
          type={type}
          trigger={
            <button type="button" className="btn-secondary px-2.5 py-1 text-xs">
              {addLabel}
            </button>
          }
        />
      </h2>
      {children}
    </section>
  );
}

function Loading() {
  return <p className="mt-3 text-sm text-muted-foreground">Carregando…</p>;
}

async function Tags() {
  await requireSession();
  const projects = await listProjects();
  if (projects.length === 0) return <p className="mt-3 text-sm text-muted-foreground">Nenhuma tag.</p>;
  const today = todayInSaoPaulo();
  const active = projects.filter((p) => !p.completedOn);
  const done = projects.filter((p) => p.completedOn);
  return (
    <div className="mt-2">
      <ProjectList projects={active} today={today} />
      {done.length > 0 && (
        <details className="mt-2 border-t border-divider pt-3">
          <summary className="cursor-pointer text-[13px] font-medium text-soft">Concluídas ({done.length})</summary>
          <ProjectList projects={done} today={today} />
        </details>
      )}
    </div>
  );
}

async function CheckingList() {
  await requireSession();
  const accounts = (await listAccounts()).filter((a) => a.type === "checking");
  if (accounts.length === 0) return <p className="mt-3 text-sm text-muted-foreground">Nenhuma conta cadastrada.</p>;
  return (
    <ul className="mt-2 divide-y divide-divider">
      {accounts.map((account) => (
        <CheckingRow key={account.id} account={account} />
      ))}
    </ul>
  );
}

/** Each card drawn as a card, with its open bill; the row scrolls sideways when they don't fit. */
async function CardWallet() {
  await requireSession();
  const [accounts, overviews] = await Promise.all([listAccounts(), listCardOverviews()]);
  const cards = accounts.filter((a) => a.type === "credit");
  if (cards.length === 0) return <p className="mt-3 text-sm text-muted-foreground">Nenhum cartão cadastrado.</p>;
  const today = todayInSaoPaulo();

  return (
    <div className="-mx-1 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-3">
      {cards.map((card) => {
        const overview = overviews.find((o) => o.id === card.id);
        const cycle =
          card.closingDay && card.dueDay
            ? upcomingCycles({ closingDay: card.closingDay, dueDay: card.dueDay, expectedClose: overview?.expectedClose ?? null }, today, addDays(today, 70))[0]
            : undefined;
        return (
          <CreditCardTile
            key={card.id}
            card={card}
            openAmount={overview?.openAmount ?? 0}
            purchaseCount={overview?.purchaseCount ?? 0}
            cycle={cycle ?? null}
          />
        );
      })}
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
        para importar numa conta conectada, desconecte-a em Contas, abaixo.
      </p>
    );
  }
  if (accounts.length === 0) {
    return (
      <p className="text-sm text-soft">
        Cadastre uma conta ou cartão abaixo antes de importar.
      </p>
    );
  }
  return <ImportForm accounts={accounts.map(({ id, name, type }) => ({ id, name, type }))} />;
}
