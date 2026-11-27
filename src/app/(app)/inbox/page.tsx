import Link from "next/link";
import { Suspense } from "react";
import { InboxItemCard } from "@/features/inbox/components/inbox-item-card";
import { NewTransactions } from "@/features/inbox/components/new-transactions";
import { listInboxItems, listNewTransactions, type InboxItem } from "@/features/inbox/queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import { requireSession } from "@/lib/session";

const SECTIONS: { kind: InboxItem["kind"]; title: string }[] = [
  { kind: "ambiguous", title: "Qual é a do período?" },
  { kind: "check", title: "Confirmar ocorrência" },
  { kind: "missing", title: "Não apareceram" },
  { kind: "transfer", title: "Transferências entre contas" },
  { kind: "debt", title: "Pagamento de pendência?" },
  { kind: "debt-overdue", title: "Pendências vencidas" },
  { kind: "project", title: "É de um projeto?" },
  { kind: "investment", title: "Para qual reserva?" },
];

export default function InboxPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Inbox</h1>
        <p className="text-sm text-muted-foreground">
          As transações novas, para classificar ou confirmar, e o que o app não conseguiu decidir sozinho. Cada resposta
          fica guardada e não é perguntada de novo.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <InboxView />
      </Suspense>
    </div>
  );
}

async function InboxView() {
  await requireSession();
  const [items, fresh, categories] = await Promise.all([listInboxItems(), listNewTransactions(), listCategoryOptions()]);

  if (items.length === 0 && fresh.uncategorized.length === 0 && fresh.automatic.length === 0) {
    return (
      <p className="text-sm text-soft">
        Nada pendente. Não há transações novas, as <Link href="/recurring" className="underline">recorrentes</Link> estão em
        dia e não há transferências para confirmar.
      </p>
    );
  }

  return (
    <>
      <NewTransactions uncategorized={fresh.uncategorized} automatic={fresh.automatic} categories={categories} />
      <DecisionSections items={items} />
    </>
  );
}

function DecisionSections({ items }: { items: InboxItem[] }) {
  return SECTIONS.map(({ kind, title }) => {
    const list = items.filter((i) => i.kind === kind);
    if (list.length === 0) return null;
    return (
      <section key={kind} className="space-y-3">
        <h2 className="text-lg font-semibold">
          {title} <span className="text-sm font-normal text-muted-foreground">({list.length})</span>
        </h2>
        <ul className="space-y-3">
          {list.map((item) => (
            <InboxItemCard key={item.key} item={item} />
          ))}
        </ul>
      </section>
    );
  });
}
