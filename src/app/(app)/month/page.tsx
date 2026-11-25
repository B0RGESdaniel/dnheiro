import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { GoalForm } from "@/features/goals/components/goal-form";
import { GoalRow } from "@/features/goals/components/goal-row";
import { listMonthGoals } from "@/features/goals/queries";
import { CategoryBars } from "@/features/month/components/category-bars";
import { getMonthSummary } from "@/features/month/queries";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { summarizeRecurring } from "@/features/recurring/summary";
import { UNCATEGORIZED } from "@/features/transactions/filters";
import { listCategoryOptions } from "@/features/transactions/queries";
import {
  currentYearMonth,
  formatYearMonth,
  isValidYearMonth,
  shiftYearMonth,
  todayInSaoPaulo,
  type YearMonth,
} from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function MonthPage({ searchParams }: PageProps<"/month">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
      <MonthView searchParams={searchParams} />
    </Suspense>
  );
}

function transactionsHref(month: YearMonth, categoryId?: string | null): string {
  const params = new URLSearchParams({ m: month });
  if (categoryId !== undefined) params.set("category", categoryId ?? UNCATEGORIZED);
  return `/transactions?${params}`;
}

async function MonthView({ searchParams }: Pick<PageProps<"/month">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const isCurrent = month === currentYearMonth();
  const [summary, recurring, goals, categories] = await Promise.all([
    getMonthSummary(month),
    isCurrent ? listRecurringExpenses() : Promise.resolve([]),
    listMonthGoals(month),
    listCategoryOptions(),
  ]);
  const withGoal = new Set(goals.map((g) => g.categoryId));
  const stillDue = isCurrent ? summarizeRecurring(recurring, todayInSaoPaulo()).stillDue : 0;
  const variable = summary.expense - summary.fixedExpense;

  return (
    <div className="space-y-10">
      <header className="flex items-center gap-3">
        <Link href={`/month?m=${shiftYearMonth(month, -1)}`} className="btn-secondary" aria-label="Mês anterior">
          ←
        </Link>
        <h1 className="min-w-52 text-center text-2xl font-semibold capitalize">{formatYearMonth(month)}</h1>
        <Link href={`/month?m=${shiftYearMonth(month, 1)}`} className="btn-secondary" aria-label="Próximo mês">
          →
        </Link>
      </header>

      <section aria-label="Resumo">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Tile label="Entradas" value={summary.income} />
          <Tile
            label="Saídas"
            value={summary.expense}
            detail={
              summary.fixedExpense !== 0 || stillDue > 0 ? (
                <>
                  Fixas {formatBRL(summary.fixedExpense)} · Variáveis {formatBRL(variable)}
                  {stillDue > 0 && (
                    <>
                      <br />
                      <Link href="/recurring" className="underline">
                        + {formatBRL(stillDue)} de fixos ainda previstos
                      </Link>
                    </>
                  )}
                </>
              ) : undefined
            }
          />
          <Tile label="Saldo" value={summary.balance} emphasis />
        </dl>
        <p className="mt-2 text-xs text-zinc-500">
          Transferências entre contas e pagamentos de fatura não entram.{" "}
          <Link href={transactionsHref(month)} className="underline">
            Ver transações do mês
          </Link>
        </p>
      </section>

      <section className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Metas</h2>
          <p className="text-sm text-zinc-500">
            Por categoria, valem todo mês: teto de gasto ou meta de receita, pelo líquido da categoria. No mês atual, o
            teto conta também parcelas e fixos que ainda vão cair.
          </p>
        </div>
        {goals.length > 0 && (
          <ul className="divide-y divide-zinc-100 border-y border-zinc-200">
            {goals.map((goal) => (
              <GoalRow key={goal.id} goal={goal} />
            ))}
          </ul>
        )}
        <details className="text-sm" open={goals.length === 0}>
          <summary className="cursor-pointer text-zinc-600">Nova meta</summary>
          <div className="pt-3">
            <GoalForm categories={categories.filter((c) => !withGoal.has(c.id)).map(({ id, name }) => ({ id, name }))} />
          </div>
        </details>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Gastos por categoria</h2>
        <CategoryBars
          items={summary.spending}
          hrefFor={(id) => transactionsHref(month, id)}
          empty="Nenhum gasto neste mês."
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Entradas por categoria</h2>
        <CategoryBars
          items={summary.earnings}
          hrefFor={(id) => transactionsHref(month, id)}
          empty="Nenhuma entrada neste mês."
        />
      </section>
    </div>
  );
}

function Tile({
  label,
  value,
  emphasis = false,
  detail,
}: {
  label: string;
  value: number;
  emphasis?: boolean;
  detail?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-zinc-200 px-4 py-3">
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className={`text-2xl tabular-nums ${emphasis ? "font-semibold" : ""}`}>{formatBRL(value)}</dd>
      {detail && <dd className="mt-1 text-xs text-zinc-500 tabular-nums">{detail}</dd>}
    </div>
  );
}
