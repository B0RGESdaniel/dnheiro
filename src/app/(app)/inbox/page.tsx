import Link from "next/link";
import { Suspense } from "react";
import { InboxItemCard } from "@/features/inbox/components/inbox-item-card";
import { listInboxItems, type InboxItem } from "@/features/inbox/queries";
import { requireSession } from "@/lib/session";

const SECTIONS: { kind: InboxItem["kind"]; title: string }[] = [
  { kind: "ambiguous", title: "Qual é a do período?" },
  { kind: "check", title: "Confirmar ocorrência" },
  { kind: "missing", title: "Não apareceram" },
  { kind: "transfer", title: "Transferências entre contas" },
  { kind: "debt", title: "Pagamento de pendência?" },
  { kind: "debt-overdue", title: "Pendências vencidas" },
  { kind: "project", title: "É de um projeto?" },
  { kind: "investment", title: "Para qual objetivo?" },
];

export default function InboxPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Inbox</h1>
        <p className="text-sm text-zinc-500">
          O que o app não conseguiu decidir sozinho. Cada resposta fica guardada e não é perguntada de novo.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
        <InboxView />
      </Suspense>
    </div>
  );
}

async function InboxView() {
  await requireSession();
  const items = await listInboxItems();

  if (items.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        Nada pendente. As <Link href="/recurring" className="underline">despesas fixas</Link> estão em dia e não há
        transferências para confirmar.
      </p>
    );
  }

  return SECTIONS.map(({ kind, title }) => {
    const list = items.filter((i) => i.kind === kind);
    if (list.length === 0) return null;
    return (
      <section key={kind} className="space-y-3">
        <h2 className="text-lg font-semibold">
          {title} <span className="text-sm font-normal text-zinc-500">({list.length})</span>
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
