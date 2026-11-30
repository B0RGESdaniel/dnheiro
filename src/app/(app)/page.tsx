import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MonthNav } from "@/components/page-header";
import { upcomingCycles } from "@/features/bills/cycles";
import { datedPlanned, getDailySpent, getPlanMonth, type PlanMonth } from "@/features/budget/plan-queries";
import { getCashFlow } from "@/features/cash-flow/queries";
import { HoldingFundChips } from "@/features/funds/components/holding-fund-chips";
import { listPendingHoldings } from "@/features/funds/queries";
import { listInboxItems } from "@/features/inbox/queries";
import { countUnreviewed } from "@/features/transactions/queries";
import { SpendChart } from "@/features/month/components/spend-chart";
import { listBalances, listCardOverviews, type AccountBalance, type CardOverview } from "@/features/month/overview-queries";
import { categoryBar, leftState, type LeftState } from "@/features/month/overview";
import {
  addDays,
  currentYearMonth,
  formatDateTime,
  formatShortDate,
  formatYearMonth,
  isValidYearMonth,
  monthRange,
  shiftYearMonth,
  todayInSaoPaulo,
  type IsoDate,
  type YearMonth,
} from "@/lib/dates";
import { formatBRL, formatReais } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <HomeView searchParams={searchParams} />
    </Suspense>
  );
}

const UPCOMING_DAYS = 14;
const TOP_CATEGORIES = 5;

const budgetHref = (month: YearMonth) => `/planning?m=${month}`;

async function HomeView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const current = currentYearMonth();
  const month = typeof m === "string" && isValidYearMonth(m) ? m : current;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <MonthNav prev={`/?m=${shiftYearMonth(month, -1)}`} next={`/?m=${shiftYearMonth(month, 1)}`} className="capitalize sm:min-w-52">
          {formatYearMonth(month)}
        </MonthNav>
        {month > current && <span className="rounded bg-info-soft px-1.5 py-0.5 text-xs text-info">previsto</span>}
        {month < current && <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-soft">fechado</span>}
        {month !== current && (
          <Link href="/" className="text-sm text-primary hover:underline">
            Voltar para hoje
          </Link>
        )}
      </header>
      {month === current ? <CurrentMonth month={month} /> : <OtherMonth month={month} past={month < current} />}
    </div>
  );
}

async function CurrentMonth({ month }: { month: YearMonth }) {
  const today = todayInSaoPaulo();
  const until = addDays(today, UPCOMING_DAYS);
  const [data, daily, balances, cards, pending, inbox, toReview, flow, planned] = await Promise.all([
    getPlanMonth(month),
    getDailySpent(month),
    listBalances(),
    listCardOverviews(),
    listPendingHoldings(),
    listInboxItems(),
    countUnreviewed(),
    getCashFlow(until),
    datedPlanned(today, until),
  ]);
  const days = daysIn(month);
  const day = Number(today.slice(8, 10));
  // Fund questions are asked here, one holding at a time; the Inbox keeps the rest.
  const decisions = inbox.length;
  const left = leftState({ incomeTyped: data.income !== null, received: data.received, free: data.plan.free, left: data.plan.left });
  // Nothing coming in is counted: the balance after everything listed below.
  const projected = flow.hasBalance ? flow.free - planned.reduce((sum, p) => sum + p.amount, 0) : null;
  const upcoming: UpcomingItem[] = [
    ...flow.events.map((e) => ({
      date: e.date,
      label: e.label,
      amount: -e.amount,
      bill: e.kind !== "recurring" && e.kind !== "debt",
      href: e.account && e.kind !== "recurring" && e.kind !== "debt" ? `/bills?card=${e.account.id}` : null,
      color: e.account?.color ?? null,
      late: e.late,
    })),
    ...planned.map((p) => ({ date: p.date!, label: p.name, amount: p.amount, bill: false, href: null, color: null, late: false })),
  ].sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <BalanceHero balances={balances} saved={data.saved} toSave={data.plan.save} />
        <PlanHero
          data={data}
          title="Restam no mês"
          sub={<LeftLine state={left} free={data.plan.free} month={month} daysLeft={days - day} />}
          noIncome={left.kind === "no-income"}
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        {/* Two columns from lg; below it the columns dissolve and the phone order puts bills and the next days first. */}
        <div className="grid gap-4 max-lg:contents">
          <Card title="Gasto do mês" link={{ href: `/transactions?m=${month}`, label: "Transações" }} className="max-lg:order-3">
            <SpendChart daily={daily.slice(0, day)} days={days} free={data.plan.free} />
          </Card>
          {(pending.holdings.length > 0 || decisions > 0 || toReview > 0) && (
            <PendingCard holdings={pending} decisions={decisions} toReview={toReview} className="max-lg:order-4" />
          )}
          <Card title={`Próximos ${UPCOMING_DAYS} dias`} link={{ href: "/planning/recurring", label: "Recorrentes" }} className="max-lg:order-2">
            <UpcomingList items={upcoming} until={until} projected={projected} />
          </Card>
        </div>
        <div className="grid gap-4 max-lg:contents">
          <Card title="Faturas" link={{ href: "/bills", label: "Detalhes" }} className="max-lg:order-1">
            <Bills cards={cards} today={today} />
          </Card>
          <CategoriesCard data={data} className="max-lg:order-5" />
        </div>
      </div>
    </>
  );
}

/** A month other than the current one: what the plan said and, when past, how it went. */
async function OtherMonth({ month, past }: { month: YearMonth; past: boolean }) {
  const [data, daily] = await Promise.all([getPlanMonth(month), past ? getDailySpent(month) : Promise.resolve([])]);
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <PlanHero data={data} title={past ? "Sobrou no mês" : "Livre previsto"} sub={past ? `de ${formatBRL(data.plan.free)} livres` : "com o que já está contratado"} />
        <FundsHero data={data} past={past} />
      </div>
      {past && (
        <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
          <Card title="Gasto do mês" link={{ href: `/transactions?m=${month}`, label: "Transações" }}>
            <SpendChart daily={daily} days={daysIn(month)} free={data.plan.free} />
          </Card>
          <CategoriesCard data={data} />
        </div>
      )}
      {!past && (
        <p className="text-sm text-muted-foreground">
          Parcelas, recorrentes e gastos previstos dos próximos meses estão em{" "}
          <Link href="/planning/upcoming" className="text-primary hover:underline">
            Próximos meses
          </Link>
          .
        </p>
      )}
    </>
  );
}

const daysIn = (month: YearMonth) => Number(addDays(monthRange(month).end, -1).slice(8, 10));

function Card({
  title,
  link,
  className,
  children,
}: {
  title: string;
  link?: { href: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={`card @container ${className ?? ""}`}>
      <h2 className="flex items-baseline justify-between gap-2 text-[13px] font-medium text-soft">
        {title}
        {link && (
          <Link href={link.href} className="text-xs font-normal text-muted-foreground hover:text-primary">
            {link.label} ›
          </Link>
        )}
      </h2>
      {children}
    </section>
  );
}

/** "R$ 851,71" with the cents smaller. */
function Big({ cents }: { cents: number }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  return (
    <p className={`mt-2.5 mb-1 text-[34px] leading-tight font-medium tracking-tight tabular-nums ${cents < 0 ? "text-negative" : ""}`}>
      {text.slice(0, comma)}
      <span className="text-xl font-normal text-muted-foreground">{text.slice(comma)}</span>
    </p>
  );
}

function BalanceHero({ balances, saved, toSave }: { balances: AccountBalance[]; saved: number; toSave: number }) {
  const total = balances.reduce((sum, b) => sum + b.balance, 0);
  const updated = balances.reduce<Date | null>((min, b) => (min === null || b.updatedAt < min ? b.updatedAt : min), null);
  return (
    <Card title="Saldo nas contas">
      {balances.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Sem saldo do banco.</p>
      ) : (
        <>
          <Big cents={total} />
          <p className="text-[13px] text-muted-foreground">só contas correntes{updated && ` · atualizado ${formatDateTime(updated)}`}</p>
          <ul className="mt-3.5 flex flex-wrap gap-x-5 gap-y-1 border-t border-divider pt-3 text-[13px] tabular-nums">
            {balances.map((b) => (
              <li key={b.id} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: b.color }} />
                {b.name} {formatBRL(b.balance)}
              </li>
            ))}
          </ul>
        </>
      )}
      {(saved !== 0 || toSave > 0) && <SavedInMonth saved={saved} toSave={toSave} />}
    </Card>
  );
}

/** The month's net deposits into funds against what the funds ask for. */
function SavedInMonth({ saved, toSave }: { saved: number; toSave: number }) {
  const pct = toSave > 0 ? Math.min(100, (Math.max(0, saved) / toSave) * 100) : 100;
  return (
    <Link href="/net-worth" className="group mt-3 block text-[13px] tabular-nums">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-muted-foreground group-hover:text-primary">Guardado no mês</span>
        <span>
          <span className="font-medium">{formatBRL(saved)}</span>
          {toSave > 0 && <span className="text-muted-foreground"> de {formatBRL(toSave)}</span>}
        </span>
      </span>
      <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-bar-soft">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </span>
    </Link>
  );
}

function PlanHero({ data, title, sub, noIncome = false }: { data: PlanMonth; title: string; sub: ReactNode; noIncome?: boolean }) {
  const { plan } = data;
  const future = data.month > currentYearMonth();
  return (
    <Card title={title} link={{ href: budgetHref(data.month), label: "Orçamento" }}>
      {noIncome ? (
        <>
          <p className="mt-2.5 mb-1 text-xl leading-tight font-medium">Renda esperada não digitada</p>
          <Link href={budgetHref(data.month)} className="text-[13px] text-primary hover:underline">
            Digite a renda esperada no Orçamento ›
          </Link>
        </>
      ) : (
        <>
          <Big cents={future ? plan.free : plan.left} />
          <p className="text-[13px] text-muted-foreground">{sub}</p>
        </>
      )}
      <dl className="mt-3.5 grid grid-cols-2 gap-x-2 gap-y-2.5 border-t border-divider pt-3 text-xs text-muted-foreground tabular-nums @sm:grid-cols-4">
        <Flow label="Renda" value={plan.income} />
        <Flow label="Fixos" value={plan.fixed} />
        <Flow label="Guardar" value={plan.save} />
        <Flow label={future ? "Livre" : "Gasto livre"} value={future ? plan.free : plan.spent} />
      </dl>
    </Card>
  );
}

/** The line under the current month's Restam. */
function LeftLine({ state, free, month, daysLeft }: { state: LeftState; free: number; month: YearMonth; daysLeft: number }) {
  if (state.kind === "overcommitted") {
    return (
      <>
        Fixos e Guardar passam da renda em {formatBRL(state.short)} ·{" "}
        <Link href={budgetHref(month)} className="text-primary hover:underline">
          Ajustar no Orçamento ›
        </Link>
      </>
    );
  }
  if (state.kind === "over") {
    return (
      <>
        acima dos {formatBRL(state.free)} livres ·{" "}
        <Link href={budgetHref(month)} className="text-primary hover:underline">
          Ver categorias ›
        </Link>
      </>
    );
  }
  return `de ${formatBRL(free)} livres · ${daysLeft === 0 ? "último dia do mês" : `${daysLeft} ${daysLeft === 1 ? "dia" : "dias"} até o fim do mês`}`;
}

function Flow({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-foreground">{formatBRL(value)}</dd>
    </div>
  );
}

function FundsHero({ data, past }: { data: PlanMonth; past: boolean }) {
  const funds = data.funds.filter((f) => f.monthly.amount > 0 || f.deposited > 0);
  return (
    <Card title={past ? "Guardado no mês" : "Guardar"} link={{ href: budgetHref(data.month), label: "Fundos" }}>
      <Big cents={past ? data.saved : data.plan.save} />
      <p className="text-[13px] text-muted-foreground">{past ? `de ${formatBRL(data.plan.save)} planejados` : "o que os fundos pedem no mês"}</p>
      {funds.length > 0 && (
        <ul className="mt-3.5 flex flex-wrap gap-x-5 gap-y-1 border-t border-divider pt-3 text-[13px] tabular-nums">
          {funds.map((f) => (
            <li key={f.id} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: f.color }} />
              {f.name} {formatBRL(past ? f.deposited : f.monthly.amount)}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PendingCard({
  holdings,
  decisions,
  toReview,
  className,
}: {
  holdings: Awaited<ReturnType<typeof listPendingHoldings>>;
  decisions: number;
  toReview: number;
  className?: string;
}) {
  return (
    <section aria-label="Pendências" className={`card border-[color-mix(in_oklch,var(--primary)_35%,var(--border))] ${className ?? ""}`}>
      <h2 className="text-[13px] font-medium text-soft">Pendências</h2>
      <div className="mt-3 space-y-4">
        {holdings.holdings.map((h) => (
          <HoldingFundChips key={h.id} holding={h} funds={holdings.funds} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {decisions > 0 && (
          <li>
            <Link href="/inbox" className="text-primary hover:underline">
              {decisions === 1 ? "1 decisão" : `${decisions} decisões`} sobre recorrentes, transferências e dívidas ›
            </Link>
          </li>
        )}
        <li>
          {toReview > 0 ? (
            <Link href="/transactions?review=1" className="text-primary hover:underline">
              {toReview === 1 ? "1 transação" : `${toReview} transações`} para revisar ›
            </Link>
          ) : (
            <span className="text-muted-foreground">Todas as transações revisadas</span>
          )}
        </li>
      </ul>
    </section>
  );
}

type UpcomingItem = { date: IsoDate; label: string; amount: number; bill: boolean; href: string | null; color: string | null; late: boolean };

function UpcomingList({ items, until, projected }: { items: UpcomingItem[]; until: IsoDate; projected: number | null }) {
  if (items.length === 0) return <p className="mt-3 text-sm text-muted-foreground">Nada vence até {formatShortDate(until)}.</p>;
  return (
    <>
      <ul className="mt-2 divide-y divide-divider text-sm tabular-nums">
        {items.map((item, i) => {
          const label = (
            <span className={`flex min-w-0 items-center gap-1.5 ${item.bill ? "font-medium" : ""}`}>
              {item.color && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />}
              <span className="truncate">{item.label}</span>
              {item.late && <span className="rounded bg-negative-soft px-1.5 py-0.5 text-xs font-normal text-negative">atrasado</span>}
            </span>
          );
          return (
            <li key={i} className="grid grid-cols-[3.25rem_1fr_auto] items-center gap-x-2.5 py-2">
              <span className="text-xs text-muted-foreground">{formatShortDate(item.date)}</span>
              {item.href ? (
                <Link href={item.href} className="min-w-0 hover:underline">
                  {label}
                </Link>
              ) : (
                label
              )}
              <span className={item.bill ? "font-medium" : ""}>{formatBRL(item.amount)}</span>
            </li>
          );
        })}
      </ul>
      {projected !== null && (
        <p className="flex justify-between gap-3 border-t border-divider pt-2.5 text-sm tabular-nums">
          <span className="text-muted-foreground">Saldo previsto em {formatShortDate(until)}</span>
          <span className={`font-medium ${projected < 0 ? "text-negative" : ""}`}>{formatBRL(projected)}</span>
        </p>
      )}
    </>
  );
}

function Bills({ cards, today }: { cards: CardOverview[]; today: IsoDate }) {
  if (cards.length === 0) return <p className="mt-3 text-sm text-muted-foreground">Nenhum cartão.</p>;
  return (
    <ul className="mt-1 divide-y divide-divider">
      {cards.map((card) => {
        const cycle =
          card.closingDay && card.dueDay
            ? upcomingCycles({ closingDay: card.closingDay, dueDay: card.dueDay, expectedClose: card.expectedClose }, today, addDays(today, 70))[0]
            : undefined;
        return (
          <li key={card.id} className="py-3">
            <Link href={`/bills?card=${card.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-3 hover:[&_b]:underline">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: card.color }} />
                  <b className="font-medium">{card.name}</b>
                  <span className="rounded-full bg-brand-soft px-2 text-xs text-primary sm:text-[11px]">aberta</span>
                </span>
                {cycle && (
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    fecha {formatShortDate(cycle.close)} · vence {formatShortDate(cycle.due)}
                  </span>
                )}
              </span>
              <span className="text-lg font-medium tabular-nums">{formatBRL(card.openAmount)}</span>
            </Link>
            {card.unpaid.map((bill) => (
              <p key={bill.id} className={`mt-1.5 flex justify-between text-xs tabular-nums ${bill.overdue ? "text-negative" : "text-muted-foreground"}`}>
                <span>
                  fechada · {bill.overdue ? "venceu" : "vence"} {formatShortDate(bill.dueDate)}
                </span>
                <span>{formatBRL(bill.owed)}</span>
              </p>
            ))}
          </li>
        );
      })}
    </ul>
  );
}

function CategoriesCard({ data, className }: { data: PlanMonth; className?: string }) {
  const top = data.caps.filter((c) => c.parentId === null && c.spent > 0).slice(0, TOP_CATEGORIES);
  const max = Math.max(1, ...top.map((c) => c.spent));
  return (
    <Card title="Categorias" link={{ href: budgetHref(data.month), label: "Ver todas" }} className={className}>
      {top.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhum gasto no dia a dia ainda.</p>
      ) : (
        <ul className="mt-1 divide-y divide-divider text-sm tabular-nums">
          {top.map((c) => {
            const bar = categoryBar(c, max);
            // A subcategory with a cap of its own shows up only once it goes past it.
            const overChildren = data.caps.filter((k) => k.parentId === c.categoryId && k.cap !== null && k.spent > k.cap);
            return (
              <li key={c.categoryId} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 py-2.5">
                <Link href={`/transactions?${new URLSearchParams({ m: data.month, category: c.categoryId })}`} className="flex min-w-0 items-center gap-1.5 hover:underline">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                  <span className="truncate">{c.name}</span>
                </Link>
                <span className={bar.over ? "text-negative" : ""}>
                  {formatBRL(c.spent)}
                  {c.cap !== null ? (
                    <span className="text-xs text-muted-foreground"> / {formatReais(c.cap)}</span>
                  ) : (
                    c.average > 0 && <span className="text-xs text-muted-foreground"> média {formatReais(c.average)}</span>
                  )}
                </span>
                <div aria-hidden className="relative col-span-2 h-1.5 rounded-full bg-bar-soft">
                  <span className={`block h-full rounded-full ${bar.over ? "bg-negative" : "bg-primary"}`} style={{ width: `${bar.fill}%` }} />
                  {bar.tick !== null && (
                    <span className="absolute -top-[3px] h-3 w-0.5 -translate-x-1/2 rounded-full bg-foreground/55" style={{ left: `${bar.tick}%` }} />
                  )}
                </div>
                {overChildren.map((k) => (
                  <p key={k.categoryId} className="col-span-2 flex items-center gap-1.5 text-xs text-negative">
                    <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: k.color }} />
                    {k.name} passou do teto em {formatBRL(k.spent - (k.cap ?? 0))}
                  </p>
                ))}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
