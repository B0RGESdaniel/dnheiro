import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { DebtDialog } from "@/features/debts/components/debt-form";
import { DebtRow } from "@/features/debts/components/debt-row";
import { listDebts, type DebtListItem } from "@/features/debts/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function DebtsPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="A receber e a pagar" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <DebtsView />
      </Suspense>
    </div>
  );
}

async function DebtsView() {
  await requireSession();
  const debts = await listDebts();
  const today = todayInSaoPaulo();
  const open = debts.filter((d) => d.status === "open");
  const done = debts.filter((d) => d.status !== "open");

  return (
    <>
      <div className="flex flex-wrap items-start gap-3">
        <p className="max-w-prose flex-1 text-sm text-muted-foreground">
          Quem te deve e o que você deve. Pagamentos que chegam vão para o Inbox para você confirmar.
        </p>
        <DebtDialog
          today={today}
          trigger={
            <button type="button" className="btn-primary">
              Nova pendência
            </button>
          }
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
      <Section title="A receber" debts={open.filter((d) => d.direction === "in")} today={today} />
      <Section title="A pagar" debts={open.filter((d) => d.direction === "out")} today={today} />
      </div>

      {done.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer text-sm font-medium text-soft">Quitadas e encerradas ({done.length})</summary>
          <ul className="mt-2 divide-y divide-divider">
            {done.map((d) => (
              <DebtRow key={d.id} debt={d} today={today} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Section({ title, debts, today }: { title: string; debts: DebtListItem[]; today: string }) {
  const total = debts.reduce((sum, d) => sum + d.remaining, 0);
  return (
    <section className="card">
      <h2 className="flex items-baseline gap-2 text-[15px] font-semibold">
        <span className="flex-1">{title}</span>
        {debts.length > 0 && <span className="font-medium tabular-nums">{formatBRL(total)}</span>}
      </h2>
      {debts.length === 0 ? (
        <p className="pt-2 text-sm text-muted-foreground">Nada em aberto.</p>
      ) : (
        <ul className="mt-1 divide-y divide-divider">
          {debts.map((d) => (
            <DebtRow key={d.id} debt={d} today={today} />
          ))}
        </ul>
      )}
    </section>
  );
}
