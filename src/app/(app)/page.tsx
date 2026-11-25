import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { DEFAULT_HORIZON } from "@/features/cash-flow/projection";
import { getCashFlow } from "@/features/cash-flow/queries";
import { listMonthGoals } from "@/features/goals/queries";
import { CategoryBars, type BarGoal } from "@/features/month/components/category-bars";
import { NowPanel } from "@/features/month/components/now-panel";
import { listBalances, listCardOverviews } from "@/features/month/overview-queries";
import { getMonthSummary } from "@/features/month/queries";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { summarizeRecurring } from "@/features/recurring/summary";
import { UNCATEGORIZED } from "@/features/transactions/filters";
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

export default function MonthPage({ searchParams }: PageProps<"/">) {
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

async function MonthView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const isCurrent = month === currentYearMonth();
  const [summary, balances, cards, recurring, cashFlow, goals] = await Promise.all([
    getMonthSummary(month),
    listBalances(),
    listCardOverviews(),
    isCurrent ? listRecurringExpenses() : Promise.resolve([]),
    getCashFlow(DEFAULT_HORIZON),
    listMonthGoals(month),
  ]);
  const goalsOf = (kind: "cap" | "target") =>
    new Map<string, BarGoal>(
      goals
        .filter((g) => g.kind === kind)
        .map((g) => [g.categoryId, { amount: g.amount, missed: g.progress.status === "over" }]),
    );
  const over = goals.filter((g) => g.progress.status === "over").length;
  const willExceed = goals.filter((g) => g.progress.status === "will-exceed").length;
  const stillDue = isCurrent ? summarizeRecurring(recurring, todayInSaoPaulo()).stillDue : 0;
  const variable = summary.expense - summary.fixedExpense;

  return (
    <div className="space-y-10">
      <header className="flex items-center gap-3">
        <Link href={`/?m=${shiftYearMonth(month, -1)}`} className="btn-secondary" aria-label="Mês anterior">
          ←
        </Link>
        <h1 className="min-w-52 text-center text-2xl font-semibold capitalize">{formatYearMonth(month)}</h1>
        <Link href={`/?m=${shiftYearMonth(month, 1)}`} className="btn-secondary" aria-label="Próximo mês">
          →
        </Link>
      </header>

      <NowPanel balances={balances} cards={cards} cashFlow={cashFlow} />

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
        {over + willExceed > 0 && (
          <p className="mt-2 text-sm">
            <Link href={`/goals?m=${month}`} className="text-red-700 underline">
              {[
                over > 0 && `${over} ${over === 1 ? "meta estourada" : "metas estouradas"}`,
                willExceed > 0 && `${willExceed} ${willExceed === 1 ? "vai estourar" : "vão estourar"}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Link>
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Gastos por categoria</h2>
        <CategoryBars
          items={summary.spending}
          hrefFor={(id) => transactionsHref(month, id)}
          empty="Nenhum gasto neste mês."
          goals={goalsOf("cap")}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Entradas por categoria</h2>
        <CategoryBars
          items={summary.earnings}
          hrefFor={(id) => transactionsHref(month, id)}
          empty="Nenhuma entrada neste mês."
          goals={goalsOf("target")}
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
