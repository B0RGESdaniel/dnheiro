import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MonthNav } from "@/components/page-header";
import { AccountName } from "@/features/accounts/components/account-name";
import { getBudgetMonth } from "@/features/budget/queries";
import type { Projection } from "@/features/cash-flow/projection";
import { getCashFlow } from "@/features/cash-flow/queries";
import { listOpenDebts, type DebtListItem } from "@/features/debts/queries";
import type { CashMonth } from "@/features/forecast/cash";
import { ApproxBillList } from "@/features/forecast/components/approx-bills";
import { ForecastDetail } from "@/features/forecast/components/forecast-detail";
import { ForecastTable } from "@/features/forecast/components/forecast-table";
import { PlannedEntryList } from "@/features/forecast/components/planned-entries";
import type { MonthForecast } from "@/features/forecast/forecast";
import { getCashForecast, getForecasts, listPlannedEntries } from "@/features/forecast/queries";
import { CategoryBars } from "@/features/month/components/category-bars";
import { BudgetOverview, BudgetPlanBars } from "@/features/month/components/budget-overview";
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
  formatShortDate,
  formatYearMonth,
  isValidYearMonth,
  monthRange,
  monthsBetween,
  shiftYearMonth,
  todayInSaoPaulo,
  type IsoDate,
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
        <MonthNav prev={`/?m=${shiftYearMonth(month, -1)}`} next={`/?m=${shiftYearMonth(month, 1)}`} className="min-w-52 first-letter:uppercase">
          {formatYearMonth(month)}
        </MonthNav>
        {month > current && <span className="rounded bg-info-soft px-1.5 py-0.5 text-xs text-info">previsão</span>}
        {month < current && <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-soft">fechado</span>}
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
      <section aria-label="Resumo">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Tile label="Entradas previstas" value={forecast.income.total} />
          <Tile label="Saídas previstas" value={forecast.expense.total} detail={<CommittedNote forecast={forecast} />} />
          <Tile label="Resultado do mês" value={forecast.balance} detail="entradas − saídas" />
        </dl>
      </section>
      {cashMonth && <CashSection month={cashMonth} />}
      <BudgetPlanBars month={month} plan={budget.plan} />
      <ForecastDetail
        forecast={forecast}
        plannedIn={<PlannedEntryList month={month} direction="in" items={inMonth.filter((p) => p.direction === "in")} />}
        plannedOut={<PlannedEntryList month={month} direction="out" items={inMonth.filter((p) => p.direction === "out")} />}
      />
      <HowWeCalculate
        items={[
          {
            title: "Previsão do mês",
            text: "Estimada pelo histórico de cada categoria, pelo orçamento e pelo que já está comprometido: fixos, parcelas, contas a pagar e saídas planejadas. Guardar e investir saem do resultado.",
          },
          {
            title: "Saídas previstas",
            text: "Cada categoria soma o teto do orçamento ou o histórico dela, descontado o que já está em fixos e parcelas.",
          },
          ...(cashMonth
            ? [
                {
                  title: "Saldo projetado",
                  text: "Parte do saldo de hoje nas contas e segue pelo que entra e sai delas: compras no cartão só saem no vencimento da fatura, por isso o que sai das contas difere das saídas do mês.",
                },
                {
                  title: "Faturas do mês",
                  text: "Aproximadas: parcelas e fixos no cartão, mais a parte do gasto estimado das categorias que costuma ir para cada cartão (últimos 3 meses).",
                },
              ]
            : []),
          ...(budget.plan.income > 0
            ? [
                {
                  title: "Orçamento",
                  text: "Quanto o plano do mês leva em cada grupo, contra a meta do grupo (a proporção dele na renda esperada). Reservas e Investir podem passar da meta; os outros, não deveriam.",
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

/** "62% já comprometido": fixed, installments, debts and planned outflows over all expected expenses. */
function CommittedNote({ forecast }: { forecast: MonthForecast }) {
  const { committed, total } = forecast.expense;
  if (total <= 0) return null;
  return (
    <>
      {Math.round((committed / total) * 100)}% já comprometido ({formatBRL(committed)})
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
      <h3 className="pt-1 text-sm font-semibold">Faturas do mês (aproximadas)</h3>
      {month.bills.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma fatura vence neste mês.</p>
      ) : (
        <ApproxBillList bills={month.bills} />
      )}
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
            <dd className="text-right">{formatBRL(Math.abs(summary.expense))}</dd>
            <dt className="font-medium">Resultado</dt>
            <dd className={`text-right font-medium ${summary.balance < 0 ? "text-negative" : "text-positive"}`}>
              {formatBRL(summary.balance)}
            </dd>
          </dl>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            fixos {formatBRL(Math.abs(summary.fixedExpense))} · variáveis {formatBRL(Math.abs(variable))}
            {stillDue > 0 && (
              <>
                {" · "}
                <Link href="/planning/recurring" className="underline">
                  {formatBRL(stillDue)} de fixos ainda previstos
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
        <DueSection
          end={flow.end}
          events={flow.events}
          shortfall={hasBalance ? flow.shortfall : null}
          undatedPayable={flow.undatedPayable}
          receivable={receivable}
          undatedReceivable={undatedReceivable.reduce((sum, d) => sum + d.remaining, 0)}
          today={today}
        />
      )}

      <BudgetOverview
        month={month}
        plan={budget.plan}
        caps={budget.caps}
        uncapped={budget.uncapped}
        nets={budget.nets}
        actual={budget.actual}
        fixed={budget.fixed}
        uncategorized={budget.uncategorized}
        closed={!isCurrent}
        hrefFor={(id) => transactionsHref(month, id)}
      />

      <CategoryBars
        title="Entradas por categoria"
        items={summary.earnings}
        hrefFor={(id) => transactionsHref(month, id)}
        empty="Nenhuma entrada neste mês."
      />

      {isCurrent && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Próximos meses</h2>
          <ForecastTable months={forecasts} cash={cash?.months ?? null} />
        </section>
      )}

      <HowWeCalculate
        items={[
          {
            title: "Orçamento",
            text: "Esperado: em Fixos, o que já caiu mais o que ainda falta cair de cada fixo, pela categoria dele; nos outros grupos, o teto (com parcelas) ou a média das categorias sem teto. Real: o que já aconteceu no mês. O gasto sem categoria fica fora dos grupos até ser classificado.",
          },
          ...(isCurrent
            ? [
                {
                  title: "Próximos meses",
                  text: "Previsão pelo histórico de cada categoria, tetos do orçamento, fixos, parcelas, 13º e férias, entradas e saídas planejadas e o que vence. O saldo projetado parte do saldo de hoje e segue pelo que entra e sai das contas: compras no cartão só saem no vencimento da fatura. Clique num mês para ver o detalhe.",
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

/**
 * What's due to leave and to arrive by the end of the month. A side with items gets its title and
 * list; an empty side shrinks to a line, so an empty month takes one line instead of two columns.
 */
function DueSection({
  end,
  events,
  shortfall,
  undatedPayable,
  receivable,
  undatedReceivable,
  today,
}: {
  end: IsoDate;
  events: Projection["events"];
  shortfall: IsoDate | null;
  undatedPayable: number;
  receivable: DebtListItem[];
  undatedReceivable: number;
  today: IsoDate;
}) {
  const until = formatShortDate(end);
  const pay = events.length > 0 && (
    <div className="min-w-0 space-y-2">
      <h2 className="text-lg font-semibold">A pagar até {until}</h2>
      <UpcomingList events={events} />
    </div>
  );
  const receive = receivable.length > 0 && (
    <div className="min-w-0 space-y-2">
      <h2 className="text-lg font-semibold">A receber até {until}</h2>
      <ul className="divide-y divide-divider border-y border-border text-sm">
        {receivable.map((d) => (
          <li key={d.id} className="flex items-baseline gap-3 py-2">
            <span className="w-12 text-muted-foreground tabular-nums">{formatShortDate(d.dueDate!)}</span>
            <span className="flex-1">
              {d.name}
              {d.dueDate! < today && <span className="ml-2 rounded bg-negative-soft px-1.5 py-0.5 text-xs text-negative">atrasado</span>}
            </span>
            <span className="tabular-nums">{formatBRL(d.remaining)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
  const nothing = !pay && !receive ? `Nada a pagar nem a receber até ${until}.` : !pay ? `Nada a pagar até ${until}.` : !receive ? `Nada a receber até ${until}.` : null;
  const undated = [
    undatedPayable > 0 && `${formatBRL(undatedPayable)} a pagar sem data`,
    undatedReceivable > 0 && `${formatBRL(undatedReceivable)} a receber sem data`,
  ].filter(Boolean);

  return (
    <section className="space-y-3">
      {(pay || receive) && <div className="grid gap-8 lg:grid-cols-2">{pay}{receive}</div>}
      {shortfall && (
        <p className="rounded-md bg-negative-soft px-3 py-2 text-sm text-negative">
          Se nada entrar, o saldo fica negativo em {formatShortDate(shortfall)}.
        </p>
      )}
      <p className="text-sm text-muted-foreground tabular-nums">
        {nothing && <>{nothing} </>}
        {undated.length > 0 && <>{undated.join(" · ")}, fora da lista. </>}
        <Link href="/planning/debts" className="underline">
          Ver pendências
        </Link>
      </p>
    </section>
  );
}

/** The page's explanations, folded at the bottom so the sections carry only titles and figures. */
function HowWeCalculate({ items }: { items: { title: string; text: string }[] }) {
  return (
    <details className="border-t border-border pt-4 text-sm">
      <summary className="cursor-pointer text-muted-foreground">Como calculamos</summary>
      <dl className="mt-3 max-w-prose space-y-3">
        {items.map((item) => (
          <div key={item.title}>
            <dt className="font-medium">{item.title}</dt>
            <dd className="text-muted-foreground">{item.text}</dd>
          </div>
        ))}
      </dl>
    </details>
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
