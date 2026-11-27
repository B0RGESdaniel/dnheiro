import { Suspense } from "react";
import { DebtDialog } from "@/features/debts/components/debt-form";
import { DebtRow } from "@/features/debts/components/debt-row";
import { listDebts, type DebtListItem } from "@/features/debts/queries";
import { listPlannedProjectIncome, type PlannedProjectIncome } from "@/features/projects/queries";
import Link from "next/link";
import { formatYearMonth, todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function DebtsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">A receber e a pagar</h1>
        <p className="text-sm text-muted-foreground">
          Quem te deve e o que você deve. Pagamentos que chegam vão para o Inbox para você confirmar; o que você deve com
          data entra no fluxo de caixa.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <DebtsView />
      </Suspense>
    </div>
  );
}

async function DebtsView() {
  await requireSession();
  const [debts, projectIncome] = await Promise.all([listDebts(), listPlannedProjectIncome()]);
  const today = todayInSaoPaulo();
  const open = debts.filter((d) => d.status === "open");
  const done = debts.filter((d) => d.status !== "open");

  return (
    <>
      <DebtDialog
        today={today}
        trigger={
          <button type="button" className="btn-primary">
            Nova pendência
          </button>
        }
      />
      <Section title="A receber" debts={open.filter((d) => d.direction === "in")} today={today} />
      {projectIncome.length > 0 && <ProjectIncome items={projectIncome} />}
      <Section title="A pagar" debts={open.filter((d) => d.direction === "out")} today={today} />

      {done.length > 0 && (
        <details className="space-y-2">
          <summary className="cursor-pointer text-sm font-medium text-soft">Quitadas e encerradas ({done.length})</summary>
          <ul className="divide-y divide-border border-y border-border">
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
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">
        {title}{" "}
        {debts.length > 0 && <span className="text-sm font-normal text-muted-foreground tabular-nums">{formatBRL(total)}</span>}
      </h2>
      {debts.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada em aberto.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {debts.map((d) => (
            <DebtRow key={d.id} debt={d} today={today} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Read-only: managed in Projetos, where the item is marked received. */
function ProjectIncome({ items }: { items: PlannedProjectIncome[] }) {
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  return (
    <section className="space-y-2">
      <h3 className="font-medium">
        Receitas previstas de projetos <span className="text-sm font-normal text-muted-foreground tabular-nums">{formatBRL(total)}</span>
      </h3>
      <ul className="divide-y divide-divider text-sm">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 py-1.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: i.project.color }} />
            <span className="min-w-0 flex-1 truncate">
              {i.project.name} · {i.name}
            </span>
            <span className="w-24 text-xs text-muted-foreground capitalize">{i.month ? formatYearMonth(i.month) : "sem mês"}</span>
            <span className="w-24 text-right text-positive tabular-nums">{formatBRL(i.amount)}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Marque o recebimento no item, em{" "}
        <Link href="/projects" className="underline">
          Projetos
        </Link>
        .
      </p>
    </section>
  );
}
