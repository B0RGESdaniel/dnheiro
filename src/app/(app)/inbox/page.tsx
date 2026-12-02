import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listAccounts } from "@/features/accounts/queries";
import { getReview } from "@/features/review/queries";
import { listGoalOptions } from "@/features/goals/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { TransactionTable } from "@/features/transactions/components/transaction-table";
import { parseFilters } from "@/features/transactions/filters";
import { listCategoryOptions, listReviewTransactions } from "@/features/transactions/queries";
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
  const { questions } = await getReview();
  const [{ asked, toReview, waiting }, accounts, categories, projects, goals] = await Promise.all([
    listReviewTransactions(parseFilters({}), Object.keys(questions)),
    listAccounts(),
    listCategoryOptions(),
    listProjectOptions(),
    listGoalOptions(),
  ]);
  const rows = [...asked, ...toReview];

  if (rows.length === 0) {
    return <p className="text-sm text-soft">Nada pendente: todas as transações estão revisadas e não há nada para decidir.</p>;
  }

  return (
    <>
      {rows.length > 0 && (
        <TransactionTable
          rows={rows}
          // Nothing beyond these rows to select: "select all matching" never shows here.
          total={rows.length}
          search=""
          questions={questions}
          categories={categories}
          projects={projects}
          goals={goals}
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
