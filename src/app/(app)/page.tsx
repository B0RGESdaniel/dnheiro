import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AccountName } from "@/features/accounts/components/account-name";
import { BUDGET_GROUPS, type BudgetGroup, type BudgetPlan } from "@/features/budget/budget";
import { getBudgetMonth } from "@/features/budget/queries";
import { getCashFlow } from "@/features/cash-flow/queries";
import { CategoryBars } from "@/features/month/components/category-bars";
import { SpendingList } from "@/features/month/components/spending-list";
import { UpcomingList } from "@/features/month/components/upcoming-list";
import { listBalances, type AccountBalance } from "@/features/month/overview-queries";
import { getMonthSummary } from "@/features/month/queries";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { summarizeRecurring } from "@/features/recurring/summary";
import { UNCATEGORIZED } from "@/features/transactions/filters";
import {
  addDays,
  currentYearMonth,
  formatDateTime,
  formatIsoDate,
  formatYearMonth,
  isValidYearMonth,
  monthRange,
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

const GROUP_LABELS: Record<BudgetGroup, string> = { fixed: "Fixas", variable: "Variáveis", save: "Guardar", invest: "Investir" };

async function MonthView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const isCurrent = month === currentYearMonth();
  const lastDay = addDays(monthRange(month).end, -1);
  const [summary, recurring, budget, balances, flow] = await Promise.all([
    getMonthSummary(month),
    isCurrent ? listRecurringExpenses() : Promise.resolve([]),
    getBudgetMonth(month),
    isCurrent ? listBalances() : Promise.resolve([]),
    isCurrent ? getCashFlow(lastDay) : Promise.resolve(null),
  ]);
  const stillDue = isCurrent ? summarizeRecurring(recurring, todayInSaoPaulo()).stillDue : 0;
  const variable = summary.expense - summary.fixedExpense;
  const hasBalance = flow?.hasBalance ?? false;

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
        {!isCurrent && (
          <Link href="/" className="text-sm underline">
            mês atual
          </Link>
        )}
      </header>

      <section aria-label="Resumo" className="space-y-2">
        <dl className={`grid gap-3 ${isCurrent && hasBalance ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
          {isCurrent && hasBalance && flow && (
            <Tile label="Saldo nas contas" value={flow.startBalance} detail={<BalanceList balances={balances} />} />
          )}
          <Tile label="Entradas" value={summary.income} />
          <Tile
            label="Saídas"
            value={summary.expense}
            detail={
              summary.fixedExpense !== 0 || stillDue > 0 ? (
                <>
                  fixas {formatBRL(summary.fixedExpense)} · variáveis {formatBRL(variable)}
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
          {isCurrent && flow ? (
            <Tile
              label="A receber até o fim do mês"
              value={flow.receivable}
              detail={
                <Link href="/debts" className="underline">
                  ver pendências
                </Link>
              }
            />
          ) : (
            <Tile label="Entradas − saídas" value={summary.balance} />
          )}
        </dl>
        <p className="text-xs text-zinc-500">
          {isCurrent && <>Entradas − saídas no mês: {formatBRL(summary.balance)}. </>}
          Transferências entre contas e pagamentos de fatura não entram.{" "}
          <Link href={transactionsHref(month)} className="underline">
            Ver transações do mês
          </Link>
        </p>
      </section>

      <BudgetLine month={month} plan={budget.plan} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Gastos por categoria</h2>
        <SpendingList
          items={summary.spending}
          caps={budget.caps}
          hrefFor={(id) => transactionsHref(month, id)}
          empty="Nenhum gasto neste mês."
        />
      </section>

      {isCurrent && flow && hasBalance && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Próximos dias</h2>
          <p className="text-sm text-zinc-500">
            O que ainda sai das contas até {formatIsoDate(flow.end)}: faturas, parcelas, fixos e o que você deve com data.
          </p>
          {flow.events.length === 0 ? (
            <p className="text-sm text-zinc-500">Nada comprometido até o fim do mês.</p>
          ) : (
            <UpcomingList events={flow.events} />
          )}
          {flow.shortfall && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
              Se nada entrar, o saldo fica negativo em {formatIsoDate(flow.shortfall)}.
            </p>
          )}
          {flow.undatedPayable > 0 && (
            <p className="text-xs text-zinc-500">
              {formatBRL(flow.undatedPayable)} a pagar sem data, fora da lista.{" "}
              <Link href="/debts" className="underline">
                Ver pendências
              </Link>
            </p>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Entradas por categoria</h2>
        <CategoryBars items={summary.earnings} hrefFor={(id) => transactionsHref(month, id)} empty="Nenhuma entrada neste mês." />
      </section>
    </div>
  );
}

/** The month's plan in one line: each group's share of the income, against its target, and what's free. */
function BudgetLine({ month, plan }: { month: YearMonth; plan: BudgetPlan }) {
  const adjust = (
    <Link href={`/budget?m=${month}`} className="text-sm underline">
      Ajustar orçamento
    </Link>
  );
  if (plan.income <= 0) {
    return (
      <section className="flex flex-wrap items-baseline gap-3 text-sm">
        <h2 className="text-lg font-semibold">Orçamento</h2>
        <span className="flex-1 text-zinc-500">Defina a renda esperada e a divisão em proporções.</span>
        {adjust}
      </section>
    );
  }
  const pct = (cents: number) => `${Math.round((cents / plan.income) * 100)}%`;
  return (
    <section className="space-y-1">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <h2 className="text-lg font-semibold">Orçamento</h2>
        {BUDGET_GROUPS.map((group) => {
          const row = plan.groups[group];
          const over = row.target !== null && row.planned > row.target && (group === "fixed" || group === "variable");
          return (
            <span key={group} className={`tabular-nums ${over ? "text-red-700" : ""}`}>
              {GROUP_LABELS[group]} {pct(row.planned)}
              {row.shareBp !== null && <span className="text-zinc-500"> / {Math.round(row.shareBp / 100)}%</span>}
            </span>
          );
        })}
        <span className={`font-medium tabular-nums ${plan.free < 0 ? "text-red-700" : "text-green-700"}`}>
          Livre {formatBRL(plan.free)}
        </span>
        <span className="ml-auto">{adjust}</span>
      </div>
      <p className="text-xs text-zinc-500">Plano do mês sobre a renda esperada de {formatBRL(plan.income)}; depois da barra, a meta.</p>
    </section>
  );
}

function BalanceList({ balances }: { balances: AccountBalance[] }) {
  if (balances.length < 2) return null;
  return (
    <details>
      <summary className="cursor-pointer">por conta</summary>
      <ul className="mt-1 space-y-0.5">
        {balances.map((b) => (
          <li key={b.id} className="flex items-baseline gap-2" title={`atualizado em ${formatDateTime(b.updatedAt)}`}>
            <AccountName name={b.name} color={b.color} className="flex-1" />
            <span className="tabular-nums">{formatBRL(b.balance)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Tile({ label, value, detail }: { label: string; value: number; detail?: ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-200 px-4 py-3">
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="text-2xl tabular-nums">{formatBRL(value)}</dd>
      {detail && <dd className="mt-1 text-xs text-zinc-500 tabular-nums">{detail}</dd>}
    </div>
  );
}
