import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { upcomingCycles } from "@/features/bills/cycles";
import { datedPlanned, getDailySpent, getPlanMonth, type PlanMonth } from "@/features/budget/plan-queries";
import { getCashFlow } from "@/features/cash-flow/queries";
import { inboxCount } from "@/features/inbox/queries";
import { CLOSING_COOKIE, showClosing } from "@/features/month/closing";
import { ClosingCard } from "@/features/month/components/closing-card";
import { SpendChart } from "@/features/month/components/spend-chart";
import { listBalances, listCardOverviews, type AccountBalance, type CardOverview } from "@/features/month/overview-queries";
import { categoryBar, dayToDay, type DayToDay } from "@/features/month/overview";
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

const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Today only: other months, past and ahead, live in the Orçamento. */
async function HomeView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const month = currentYearMonth();
  // Links from when the Início browsed months.
  if (typeof m === "string" && isValidYearMonth(m) && m !== month) redirect(budgetHref(m));
  const today = todayInSaoPaulo();
  const until = addDays(today, UPCOMING_DAYS);
  const previous = shiftYearMonth(month, -1);
  const closing = showClosing(today, previous, (await cookies()).get(CLOSING_COOKIE)?.value);
  const [data, daily, balances, cards, inbox, flow, planned, closed] = await Promise.all([
    getPlanMonth(month),
    getDailySpent(month),
    listBalances(),
    listCardOverviews(),
    inboxCount(),
    getCashFlow(until),
    datedPlanned(today, until),
    closing ? getPlanMonth(previous) : null,
  ]);
  const days = daysIn(month);
  const day = Number(today.slice(8, 10));
  const money = dayToDay({
    salarySet: data.income.configured,
    received: data.received,
    carry: data.plan.carry,
    income: data.plan.income,
    fixed: data.plan.fixed,
    target: data.target.amount,
    spent: data.plan.spent,
    saved: data.saved,
  });
  // The balance after everything listed below, the paychecks included.
  const projected = flow.hasBalance ? flow.free - planned.reduce((sum, p) => sum + p.amount, 0) : null;
  const upcoming: UpcomingItem[] = [
    ...flow.events.map((e) => {
      const bill = e.kind === "bill" || e.kind === "open-bill" || e.kind === "future-bill";
      return {
        date: e.date,
        label: e.label,
        // Positive = going out; a paycheck is negative.
        amount: -e.amount,
        bill,
        href: bill && e.account ? `/transactions/bills?card=${e.account.id}` : null,
        color: e.account?.color ?? null,
        late: e.late,
      };
    }),
    ...planned.map((p) => ({ date: p.date!, label: p.name, amount: p.amount, bill: false, href: null, color: null, late: false })),
  ].sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl font-semibold">Hoje</h1>
        <p className="text-sm text-muted-foreground">{longDate.format(new Date(`${today}T12:00:00Z`))}</p>
      </header>
      {closed && <ClosingCard closed={closed} current={data} />}
      <div className="grid gap-4 md:grid-cols-2">
        <BalanceHero balances={balances} data={data} />
        <LeftHero data={data} money={money} daysLeft={days - day} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        {/* Two columns from lg; below it the columns dissolve and the phone order puts bills and the next days first. */}
        <div className="grid gap-4 max-lg:contents">
          <Card title="Gasto do mês" link={{ href: `/transactions?m=${month}`, label: "Transações" }} className="max-lg:order-3">
            <SpendChart
              daily={daily.slice(0, day)}
              days={days}
              budget={money.budget}
              budgetLabel={money.budget < data.target.amount ? "o que o mês tem" : "alvo do mês"}
            />
          </Card>
          {inbox > 0 && <PendingCard count={inbox} className="max-lg:order-4" />}
          <Card title={`Próximos ${UPCOMING_DAYS} dias`} link={{ href: "/planning/commitments", label: "Compromissos" }} className="max-lg:order-2">
            <UpcomingList items={upcoming} until={until} projected={projected} />
          </Card>
        </div>
        <div className="grid gap-4 max-lg:contents">
          <Card title="Faturas" link={{ href: "/transactions/bills", label: "Detalhes" }} className="max-lg:order-1">
            <Bills cards={cards} today={today} />
          </Card>
          <CategoriesCard data={data} className="max-lg:order-5" />
        </div>
      </div>
    </div>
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
function Big({ cents, negative = cents < 0 }: { cents: number; negative?: boolean }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  return (
    <p className={`mt-2.5 mb-1 text-[34px] leading-tight font-medium tracking-tight tabular-nums ${negative ? "text-negative" : ""}`}>
      {text.slice(0, comma)}
      <span className="text-xl font-normal text-muted-foreground">{text.slice(comma)}</span>
    </p>
  );
}

function BalanceHero({ balances, data }: { balances: AccountBalance[]; data: PlanMonth }) {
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
                <ColorDot color={b.color} className="size-2" />
                {b.name} {formatBRL(b.balance)}
              </li>
            ))}
          </ul>
        </>
      )}
      {(data.saved !== 0 || data.asked > 0 || data.capacity > 0) && <SavedInMonth data={data} />}
    </Card>
  );
}

/** What was really deposited in the month, against what fits to set aside; what the deadline goals ask comes under it. */
function SavedInMonth({ data }: { data: PlanMonth }) {
  const { saved, asked, capacity } = data;
  const fits = Math.max(0, capacity);
  const pct = fits > 0 ? Math.min(100, (Math.max(0, saved) / fits) * 100) : saved > 0 ? 100 : 0;
  const lacking = data.funds.map((f) => ({ name: f.name, missing: f.monthly.amount - Math.max(0, f.deposited) })).filter((f) => f.missing > 0);
  const missing = lacking.reduce((sum, f) => sum + f.missing, 0);
  return (
    <Link href="/net-worth" className="group mt-3 block text-[13px] tabular-nums">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-muted-foreground group-hover:text-primary">Guardado no mês</span>
        <span>
          <span className="font-medium">{formatBRL(saved)}</span>
          <span className="text-muted-foreground">{fits > 0 ? ` de ${formatBRL(fits)} que cabem` : " · nada cabe guardar"}</span>
        </span>
      </span>
      <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-bar-soft">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </span>
      {asked > 0 && (
        <span className="mt-1.5 block text-xs text-muted-foreground">
          as metas pedem {formatBRL(asked)}
          {lacking.length > 0 &&
            (lacking.length === 1 ? ` · falta ${formatBRL(missing)} para ${lacking[0]!.name}` : ` · faltam ${formatBRL(missing)} para ${lacking.length} metas`)}
        </span>
      )}
    </Link>
  );
}

/** The month's day-to-day money: the target (or what the month has, if less) against what was spent. */
function LeftHero({ data, money, daysLeft }: { data: PlanMonth; money: DayToDay; daysLeft: number }) {
  const { state } = money;
  const target = data.target.amount;
  const toBudget = (text: string) => (
    <Link href={budgetHref(data.month)} className="text-primary hover:underline">
      {text}
    </Link>
  );
  const title =
    state.kind === "over" ? (state.budget < target ? "Passou do que o mês tem" : "Passou do alvo") : state.kind === "overcommitted" ? "Fixos passam do que o mês tem" : "Restam no mês";
  const days = daysLeft === 0 ? "último dia do mês" : `${daysLeft} ${daysLeft === 1 ? "dia" : "dias"} até o fim do mês`;

  return (
    <Card title={title} link={{ href: budgetHref(data.month), label: "Orçamento" }}>
      {state.kind === "no-income" ? (
        <>
          <p className="mt-2.5 mb-1 text-xl leading-tight font-medium">Salário não informado</p>
          <Link href="/settings/salary" className="text-[13px] text-primary hover:underline">
            Informe o salário em Ajustes ›
          </Link>
        </>
      ) : state.kind === "overcommitted" ? (
        <>
          <Big cents={state.short} negative />
          <p className="text-[13px] text-muted-foreground">
            a mais que a renda e o que veio do mês passado · {toBudget("Ajustar no Orçamento ›")}
          </p>
        </>
      ) : state.kind === "over" ? (
        <>
          <Big cents={state.over} negative />
          <p className="text-[13px] text-muted-foreground tabular-nums">
            acima dos {formatBRL(state.budget)} {state.budget < target ? "que o mês tem para o dia a dia" : "do alvo"} · gasto {formatBRL(data.plan.spent)}
          </p>
        </>
      ) : (
        <>
          <Big cents={state.left} />
          <p className="text-[13px] text-muted-foreground tabular-nums">
            {state.kind === "short" ? (
              <span className="text-warning">
                o mês tem {formatBRL(state.budget)} para o dia a dia, {formatBRL(state.missing)} abaixo do alvo
              </span>
            ) : (
              `do alvo de ${formatBRL(target)}`
            )}{" "}
            · gasto {formatBRL(data.plan.spent)} · {days}
          </p>
        </>
      )}
      {money.overSaved > 0 && (
        <p className="mt-3 rounded-lg border border-divider bg-sunken px-3 py-2 text-[13px] text-soft tabular-nums">
          Você aplicou <b className="font-medium text-foreground">{formatBRL(data.saved)}</b> e cabiam{" "}
          <b className="font-medium text-foreground">{formatBRL(money.fits)}</b>. Os {formatBRL(money.overSaved)} a mais saíram do saldo: com o gasto até agora, o
          mês fecha em <b className={`font-medium ${money.closes < 0 ? "text-negative" : "text-foreground"}`}>{formatBRL(money.closes)}</b>. {toBudget("Ver no Orçamento ›")}
        </p>
      )}
      {/* The same sum as the Orçamento strip, so the line adds up: the carry is part of it. */}
      <dl className="mt-3.5 flex flex-wrap gap-x-5 gap-y-2.5 border-t border-divider pt-3 text-xs text-muted-foreground tabular-nums">
        {data.plan.carry !== 0 && <Flow label={`Vindo de ${previousMonth(data.month)}`} value={data.plan.carry} />}
        <Flow op={data.plan.carry !== 0 ? "+" : undefined} label="Renda" value={data.plan.income} />
        <Flow op="−" label="Fixos" value={data.plan.fixed} />
        <Flow op="−" label="Gasto alvo" value={target} />
        <Flow op="=" label="Cabe guardar" value={data.capacity} />
      </dl>
    </Card>
  );
}

const previousMonth = (month: YearMonth) => formatYearMonth(shiftYearMonth(month, -1)).slice(0, 3);

function Flow({ op, label, value }: { op?: string; label: string; value: number }) {
  return (
    <div>
      <dt>
        {op && <span aria-hidden>{op} </span>}
        {label}
      </dt>
      {/* Only the result turns red: the carry is a fact of last month, not an alarm. */}
      <dd className={`mt-0.5 text-sm font-medium ${op === "=" && value < 0 ? "text-negative" : "text-foreground"}`}>{formatBRL(value)}</dd>
    </div>
  );
}

/** Points to the Inbox, where every decision waits. */
function PendingCard({ count, className }: { count: number; className?: string }) {
  return (
    <section aria-label="Pendências" className={`card border-[color-mix(in_oklch,var(--primary)_35%,var(--border))] ${className ?? ""}`}>
      <h2 className="text-[13px] font-medium text-soft">Pendências</h2>
      <Link href="/inbox" className="mt-2 block text-sm text-primary hover:underline">
        {count === 1 ? "1 item" : `${count} itens`} no Inbox ›
      </Link>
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
              {item.color && <ColorDot color={item.color} className="size-2" />}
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
              <span className={item.bill ? "font-medium" : item.amount < 0 ? "text-positive" : ""}>
                {item.amount < 0 ? `+${formatBRL(-item.amount)}` : formatBRL(item.amount)}
              </span>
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
            <Link href={`/transactions/bills?card=${card.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-3 hover:[&_b]:underline">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5">
                  <ColorDot color={card.color} className="size-2" />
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
                  <ColorDot color={c.color} className="size-2" />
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
                    <ColorDot color={k.color} className="size-1.5" />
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
