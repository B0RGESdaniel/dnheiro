import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listAccounts } from "@/features/accounts/queries";
import { HoldingFundChips } from "@/features/funds/components/holding-fund-chips";
import { listFundOptions } from "@/features/funds/queries";
import { InboxCard, StandaloneCard } from "@/features/inbox/components/standalone-card";
import { getInbox } from "@/features/inbox/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { TransactionTable } from "@/features/transactions/components/transaction-table";
import { listCategoryOptions, listInboxTransactions } from "@/features/transactions/queries";
import { requireSession } from "@/lib/session";

export default function InboxPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Inbox" description="Tudo o que precisa de você. Cada resposta fica guardada e não é perguntada de novo." />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <InboxView />
      </Suspense>
    </div>
  );
}

async function InboxView() {
  await requireSession();
  const { questions, standalone, holdings } = await getInbox();
  const [{ asked, toReview, waiting }, accounts, categories, projects, funds] = await Promise.all([
    listInboxTransactions(Object.keys(questions)),
    listAccounts(),
    listCategoryOptions(),
    listProjectOptions(),
    listFundOptions(),
  ]);
  const rows = [...asked, ...toReview];

  if (standalone.length === 0 && holdings.holdings.length === 0 && rows.length === 0) {
    return <p className="text-sm text-soft">Nada pendente: todas as transações estão revisadas e não há nada para decidir.</p>;
  }

  return (
    <>
      {(standalone.length > 0 || holdings.holdings.length > 0) && (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {holdings.holdings.map((h) => (
            <InboxCard key={h.id} title="Ativo sem fundo" note="novo">
              <HoldingFundChips holding={h} funds={holdings.funds} />
            </InboxCard>
          ))}
          {standalone.map((item) => (
            <StandaloneCard key={item.key} item={item} />
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <TransactionTable
          rows={rows}
          // Nothing beyond these rows to select: "select all matching" never shows here.
          total={rows.length}
          search=""
          questions={questions}
          categories={categories}
          projects={projects}
          funds={funds}
          accounts={accounts.map(({ id, name }) => ({ id, name }))}
        />
      )}
      {waiting > toReview.length && (
        <p className="text-sm text-muted-foreground">
          Mostrando {toReview.length} de {waiting} para revisar. As próximas aparecem conforme estas saem da lista.
        </p>
      )}
    </>
  );
}
