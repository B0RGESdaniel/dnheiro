import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AccountName } from "@/features/accounts/components/account-name";
import { BUDGET_GROUPS, type BudgetPlan } from "@/features/budget/budget";
import { getBudgetMonth } from "@/features/budget/queries";
import { getCashFlow } from "@/features/cash-flow/queries";
import { listOpenDebts } from "@/features/debts/queries";
import type { CashMonth } from "@/features/forecast/cash";
import { ApproxBillList } from "@/features/forecast/components/approx-bills";
import { ForecastDetail } from "@/features/forecast/components/forecast-detail";
import { ForecastTable } from "@/features/forecast/components/forecast-table";
import { PlannedEntryList } from "@/features/forecast/components/planned-entries";
import type { MonthForecast } from "@/features/forecast/forecast";
import { getCashForecast, getForecasts, listPlannedEntries } from "@/features/forecast/queries";
import { CategoryBars } from "@/features/month/components/category-bars";
import { BudgetOverview, GROUP_LABELS } from "@/features/month/components/budget-overview";
import { CurrentBills } from "@/features/month/components/current-bills";
import { UpcomingList } from "@/features/month/components/upcoming-list";
import { listBalances, listCardOverviews, type AccountBalance } from "@/features/month/overview-queries";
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
  monthsBetween,
  shiftYearMonth,
  todayInSaoPaulo,
  type YearMonth,
} from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function MonthPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <MonthView searchParams={searchParams} />
    </Suspense>
  );
}

function transactionsHref(month: YearMonth, categoryId?: string | null): string {
  const params = new URLSearchParams({ m: month });
  if (categoryId !== undefined) params.set("category", categoryId ?? UNCATEGORIZED);
  return `/transactions?${params}`;
}

/** Months ahead in the current month's forecast table. */
const FORECAST_MONTHS = 6;

async function MonthView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const current = currentYearMonth();
  const month = typeof m === "string" && isValidYearMonth(m) ? m : current;

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-3">
          <Link href={`/?m=${shiftYearMonth(month, -1)}`} className="btn-secondary inline-flex size-9 items-center justify-center p-0" aria-label="Mês anterior">
            <ChevronLeft className="size-4" aria-hidden />
          </Link>
          <h1 className="min-w-52 text-center text-2xl font-semibold first-letter:uppercase">{formatYearMonth(month)}</h1>
          <Link href={`/?m=${shiftYearMonth(month, 1)}`} className="btn-secondary inline-flex size-9 items-center justify-center p-0" aria-label="Próximo mês">
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
        {month > current && <span className="rounded bg-info-soft px-2 py-0.5 text-xs text-info">previsão</span>}
        {month < current && <span className="rounded bg-muted px-2 py-0.5 text-xs text-soft">fechado</span>}
        {month !== current && (
          <Link href="/" className="text-sm underline">
            Voltar para {formatYearMonth(current)} (hoje)
          </Link>
        )}
      </header>
      {month > current ? <FutureMonth month={month} /> : <RealizedMonth month={month} isCurrent={month === current} />}
    </div>
  );
}

async function FutureMonth({ month }: { month: YearMonth }) {
  const [[forecast], budget, planned, cash] = await Promise.all([
    getForecasts(month, 1),
    getBudgetMonth(month),
    listPlannedEntries(),
    getCashForecast(monthsBetween(currentYearMonth(), month)),
  ]);
  if (!forecast) return null;
  const inMonth = planned.filter((p) => p.month === month);
  const cashMonth = cash?.months.at(-1);
  return (
    <>
      <section aria-label="Resumo" className="space-y-2">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Tile label="Entradas previstas" value={forecast.income.total} />
          <Tile label="Saídas previstas" value={forecast.expense.total} detail={<CommittedNote forecast={forecast} />} />
          <Tile label="Resultado do mês" value={forecast.balance} detail="entradas − saídas" />
        </dl>
        <p className="text-xs text-muted-foreground">
          Estimado pelo histórico de cada categoria, pelo orçamento e pelo que já está comprometido. Guardar e investir
          saem do resultado.
        </p>
      </section>
      {cashMonth && <CashSection month={cashMonth} />}
      <BudgetLine month={month} plan={budget.plan} />
      <ForecastDetail
        forecast={forecast}
        plannedIn={<PlannedEntryList month={month} direction="in" items={inMonth.filter((p) => p.direction === "in")} />}
        plannedOut={<PlannedEntryList month={month} direction="out" items={inMonth.filter((p) => p.direction === "out")} />}
      />
    </>
  );
}

/** "62% já comprometido": recurring, installments, debts and planned outflows over all expected expenses. */
function CommittedNote({ forecast }: { forecast: MonthForecast }) {
  const { committed, total } = forecast.expense;
  if (total <= 0) return null;
  return (
    <>
      {Math.round((committed / total) * 100)}% já comprometido ({formatBRL(committed)})
      <br />
      recorrentes, parcelas, a pagar e planejadas
    </>
  );
}

/** The checking balance through the month on a cash basis, and the bills due in it. */
function CashSection({ month }: { month: CashMonth }) {
  const tone = (cents: number) => (cents < 0 ? "text-negative" : "");
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Saldo projetado</h2>
      <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-2 text-sm tabular-nums">
        <div>
          <dt className="text-muted-foreground">Início do mês</dt>
          <dd className={`text-xl ${tone(month.startBalance)}`}>{formatBRL(month.startBalance)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Entra nas contas</dt>
          <dd className="text-xl">+ {formatBRL(month.income)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Sai das contas</dt>
          <dd className="text-xl">− {formatBRL(month.outflow)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Fim do mês</dt>
          <dd className={`text-xl font-medium ${tone(month.endBalance)}`}>{formatBRL(month.endBalance)}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        Regime de caixa, a partir do saldo de hoje nas contas: compras no cartão saem no vencimento da fatura, por isso o
        que sai das contas difere das saídas do mês.
      </p>
      <h3 className="pt-1 text-sm font-semibold">Faturas do mês (aproximadas)</h3>
      {month.bills.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma fatura vence neste mês.</p>
      ) : (
        <ApproxBillList bills={month.bills} />
      )}
      <p className="text-xs text-muted-foreground">
        Parcelas e recorrentes no cartão, mais a parte do gasto estimado das categorias que costuma ir para cada cartão
        (últimos 3 meses).
      </p>
    </section>
  );
}

async function RealizedMonth({ month, isCurrent }: { month: YearMonth; isCurrent: boolean }) {
  const lastDay = addDays(monthRange(month).end, -1);
  const today = todayInSaoPaulo();
  const [summary, recurring, budget, balances, cards, debts, flow, forecasts, cash] = await Promise.all([
    getMonthSummary(month),
    isCurrent ? listRecurringExpenses() : Promise.resolve([]),
    getBudgetMonth(month),
    isCurrent ? listBalances() : Promise.resolve([]),
    isCurrent ? listCardOverviews() : Promise.resolve([]),
    isCurrent ? listOpenDebts() : Promise.resolve([]),
    isCurrent ? getCashFlow(lastDay) : Promise.resolve(null),
    isCurrent ? getForecasts(shiftYearMonth(month, 1), FORECAST_MONTHS) : Promise.resolve([]),
    isCurrent ? getCashForecast(FORECAST_MONTHS) : Promise.resolve(null),
  ]);
  const stillDue = isCurrent ? summarizeRecurring(recurring, today).stillDue : 0;
  const variable = summary.expense - summary.fixedExpense;
  const hasBalance = flow?.hasBalance ?? false;
  const receivable = debts.filter((d) => d.direction === "in" && d.remaining > 0 && d.dueDate !== null && d.dueDate <= lastDay);
  const undatedReceivable = debts.filter((d) => d.direction === "in" && d.remaining > 0 && d.dueDate === null);

  return (
    <>
      <section aria-label="Resumo" className="grid gap-3 md:grid-cols-3">
        {isCurrent && (
          <Panel title="Saldo nas contas">
            {hasBalance && flow ? (
              <>
                <p className="text-2xl tabular-nums">{formatBRL(flow.startBalance)}</p>
                <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                  <BalanceList balances={balances} />
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Sem saldo do banco.</p>
            )}
          </Panel>
        )}
        {isCurrent && (
          <Panel title="Faturas atuais">
            <CurrentBills cards={cards} today={today} />
          </Panel>
        )}
        <Panel title="Resultado do mês">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm tabular-nums">
            <dt className="text-muted-foreground">Entradas</dt>
            <dd className="text-right">{formatBRL(summary.income)}</dd>
            <dt className="text-muted-foreground">Saídas</dt>
            <dd className="text-right">{formatBRL(summary.expense)}</dd>
            <dt className="font-medium">Resultado</dt>
            <dd className={`text-right font-medium ${summary.balance < 0 ? "text-negative" : "text-positive"}`}>
              {formatBRL(summary.balance)}
            </dd>
          </dl>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            saídas fixas {formatBRL(summary.fixedExpense)} · variáveis {formatBRL(variable)}
            {stillDue > 0 && (
              <>
                {" · "}
                <Link href="/recurring" className="underline">
                  {formatBRL(stillDue)} de recorrentes ainda previstos
                </Link>
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Sem transferências e pagamentos de fatura.{" "}
            <Link href={transactionsHref(month)} className="underline">
              Ver transações
            </Link>
          </p>
        </Panel>
      </section>

      {isCurrent && flow && (
        <section className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">A pagar até {formatIsoDate(flow.end)}</h2>
            {flow.events.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nada comprometido até o fim do mês.</p>
            ) : (
              <UpcomingList events={flow.events} />
            )}
            {hasBalance && flow.shortfall && (
              <p className="rounded-md bg-negative-soft px-3 py-2 text-sm text-negative">
                Se nada entrar, o saldo fica negativo em {formatIsoDate(flow.shortfall)}.
              </p>
            )}
            {flow.undatedPayable > 0 && (
              <p className="text-xs text-muted-foreground">
                {formatBRL(flow.undatedPayable)} a pagar sem data, fora da lista.{" "}
                <Link href="/debts" className="underline">
                  Ver pendências
                </Link>
              </p>
            )}
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">A receber até {formatIsoDate(flow.end)}</h2>
            {receivable.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nada a receber com data neste mês.</p>
            ) : (
              <ul className="divide-y divide-divider border-y border-border text-sm">
                {receivable.map((d) => (
                  <li key={d.id} className="flex items-baseline gap-3 py-2">
                    <span className="w-20 text-muted-foreground tabular-nums">{formatIsoDate(d.dueDate!)}</span>
                    <span className="flex-1">
                      {d.name}
                      {d.dueDate! < today && <span className="ml-2 rounded bg-negative-soft px-1.5 py-0.5 text-xs text-negative">atrasado</span>}
                    </span>
                    <span className="tabular-nums">{formatBRL(d.remaining)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              {undatedReceivable.length > 0 && (
                <>
                  {formatBRL(undatedReceivable.reduce((sum, d) => sum + d.remaining, 0))} a receber sem data.{" "}
                </>
              )}
              <Link href="/debts" className="underline">
                Ver pendências
              </Link>
            </p>
          </div>
        </section>
      )}

      <BudgetOverview
        month={month}
        plan={budget.plan}
        caps={budget.caps}
        uncapped={budget.uncapped}
        nets={budget.nets}
        actual={budget.actual}
        hrefFor={(id) => transactionsHref(month, id)}
      />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Por categoria</h2>
        <div className="grid gap-8 lg:grid-cols-2">
          <CategoryBars
            title="Entradas"
            items={summary.earnings}
            hrefFor={(id) => transactionsHref(month, id)}
            empty="Nenhuma entrada neste mês."
          />
          <CategoryBars
            title="Saídas"
            items={summary.spending}
            hrefFor={(id) => transactionsHref(month, id)}
            empty="Nenhum gasto neste mês."
          />
        </div>
      </section>

      {isCurrent && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Próximos meses</h2>
          <p className="text-sm text-muted-foreground">
            Previsão de entradas e saídas: histórico de cada categoria, tetos do orçamento, recorrentes, parcelas, 13º e férias,
            entradas e saídas planejadas e o que vence. O saldo projetado parte do saldo de hoje e segue em regime de caixa
            (compras no cartão saem no vencimento da fatura). Abra um mês para ver o detalhe.
          </p>
          <ForecastTable months={forecasts} cash={cash?.months ?? null} />
        </section>
      )}
    </>
  );
}

/** The month's plan in one line: each group's share of the income, against its target, and what's left to assign. */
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
        <span className="flex-1 text-muted-foreground">Defina a renda esperada e a divisão em proporções.</span>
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
          const over = row.target !== null && row.planned > row.target && group !== "reserves" && group !== "invest";
          return (
            <span key={group} className={`tabular-nums ${over ? "text-negative" : ""}`}>
              {GROUP_LABELS[group]} {pct(row.planned)}
              {row.shareBp !== null && <span className="text-muted-foreground"> / {Math.round(row.shareBp / 100)}%</span>}
            </span>
          );
        })}
        <span className={`font-medium tabular-nums ${plan.toAssign < 0 ? "text-negative" : "text-positive"}`}>
          A atribuir {formatBRL(plan.toAssign)}
        </span>
        <span className="ml-auto">{adjust}</span>
      </div>
      <p className="text-xs text-muted-foreground">Plano do mês sobre a renda esperada de {formatBRL(plan.income)}; depois da barra, a meta.</p>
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
    <div className="rounded-lg border border-border px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl tabular-nums">{formatBRL(value)}</dd>
      {detail && <dd className="mt-1 text-xs text-muted-foreground tabular-nums">{detail}</dd>}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-border px-4 py-3">
      <h2 className="mb-1 text-sm text-muted-foreground">{title}</h2>
      {children}
    </div>
  );
}
