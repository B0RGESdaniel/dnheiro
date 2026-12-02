import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { upcomingCycles } from "@/features/bills/cycles";
import { categoryAverages, getCategoryMonth, getDailySpent, type CategoryMonthData } from "@/features/budget/queries";
import { getCashFlow } from "@/features/cash-flow/queries";
import { getFundsMonth } from "@/features/funds/queries";
import { inboxCount } from "@/features/inbox/queries";
import { SpendChart } from "@/features/month/components/spend-chart";
import { listBalances, listCardOverviews, type AccountBalance, type CardOverview } from "@/features/month/overview-queries";
import { categoryBar } from "@/features/month/overview";
import { datedPlanned } from "@/features/planned/queries";
import {
  addDays,
  currentYearMonth,
  formatDateTime,
  formatShortDate,
  isValidYearMonth,
  monthRange,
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

const budgetHref = (month: YearMonth) => `/categories?m=${month}`;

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
  const [data, funds, averages, daily, balances, cards, inbox, flow, planned] = await Promise.all([
    getCategoryMonth(month),
    getFundsMonth(month),
    categoryAverages(),
    getDailySpent(month),
    listBalances(),
    listCardOverviews(),
    inboxCount(),
    getCashFlow(until),
    datedPlanned(today, until),
  ]);
  const days = daysIn(month);
  const day = Number(today.slice(8, 10));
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
      <div className="grid gap-4 md:grid-cols-2">
        <BalanceHero balances={balances} funds={funds} />
        <LeftHero data={data} daysLeft={days - day} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        {/* Two columns from lg; below it the columns dissolve and the phone order puts bills and the next days first. */}
        <div className="grid gap-4 max-lg:contents">
          <Card title="Gasto do mês" link={{ href: `/transactions?m=${month}`, label: "Transações" }} className="max-lg:order-3">
            <SpendChart
              daily={daily.slice(0, day)}
              days={days}
              budget={data.totals.budget}
              budgetLabel="orçado"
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
          <CategoriesCard data={data} averages={averages} className="max-lg:order-5" />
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

function BalanceHero({ balances, funds }: { balances: AccountBalance[]; funds: FundsMonth }) {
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
      {(funds.saved !== 0 || funds.asked > 0) && <SavedInMonth funds={funds} />}
    </Card>
  );
}

type FundsMonth = Awaited<ReturnType<typeof getFundsMonth>>;

/** What was really deposited in the month; what the deadline goals ask comes under it. */
function SavedInMonth({ funds }: { funds: FundsMonth }) {
  const { saved, asked } = funds;
  const pct = asked > 0 ? Math.min(100, (Math.max(0, saved) / asked) * 100) : saved > 0 ? 100 : 0;
  const lacking = funds.funds.map((f) => ({ name: f.name, missing: f.monthly.amount - Math.max(0, f.deposited) })).filter((f) => f.missing > 0);
  const missing = lacking.reduce((sum, f) => sum + f.missing, 0);
  return (
    <Link href="/net-worth" className="group mt-3 block text-[13px] tabular-nums">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-muted-foreground group-hover:text-primary">Guardado no mês</span>
        <span>
          <span className="font-medium">{formatBRL(saved)}</span>
          {asked > 0 && <span className="text-muted-foreground"> de {formatBRL(asked)} que as metas pedem</span>}
        </span>
      </span>
      <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-bar-soft">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </span>
      {lacking.length > 0 && (
        <span className="mt-1.5 block text-xs text-muted-foreground">
          {lacking.length === 1 ? `falta ${formatBRL(missing)} para ${lacking[0]!.name}` : `faltam ${formatBRL(missing)} para ${lacking.length} metas`}
        </span>
      )}
    </Link>
  );
}

/** The month's budget against what was spent: every month starts from zero. */
function LeftHero({ data, daysLeft }: { data: CategoryMonthData; daysLeft: number }) {
  const { budget, spent, left } = data.totals;
  const days = daysLeft === 0 ? "último dia do mês" : `${daysLeft} ${daysLeft === 1 ? "dia" : "dias"} até o fim do mês`;
  const link = { href: budgetHref(data.month), label: "Categorias" };

  if (budget === 0) {
    return (
      <Card title="Restam no mês" link={link}>
        <p className="mt-2.5 mb-1 text-xl leading-tight font-medium">Sem orçamento</p>
        <p className="text-[13px] text-muted-foreground tabular-nums">
          gasto {formatBRL(spent)} ·{" "}
          <Link href={link.href} className="text-primary hover:underline">
            Defina orçamentos em Categorias ›
          </Link>
        </p>
      </Card>
    );
  }
  return (
    <Card title={left < 0 ? "Passou do orçado" : "Restam no mês"} link={link}>
      <Big cents={Math.abs(left)} negative={left < 0} />
      <p className="text-[13px] text-muted-foreground tabular-nums">
        {left < 0 ? "acima dos" : "de"} {formatBRL(budget)} orçados · gasto {formatBRL(spent)} · {days}
      </p>
    </Card>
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

function CategoriesCard({ data, averages, className }: { data: CategoryMonthData; averages: Map<string | null, number>; className?: string }) {
  const top = [...data.groups.flatMap((g) => g.categories), ...data.ungrouped]
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, TOP_CATEGORIES);
  const max = Math.max(1, ...top.map((c) => c.spent));
  return (
    <Card title="Categorias" link={{ href: budgetHref(data.month), label: "Ver todas" }} className={className}>
      {top.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhum gasto ainda.</p>
      ) : (
        <ul className="mt-1 divide-y divide-divider text-sm tabular-nums">
          {top.map((c) => {
            const cap = c.budget?.amount ?? null;
            const average = averages.get(c.id) ?? 0;
            const bar = categoryBar({ spent: c.spent, cap, average }, max);
            return (
              <li key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 py-2.5">
                <Link href={`/transactions?${new URLSearchParams({ m: data.month, category: c.id })}`} className="flex min-w-0 items-center gap-1.5 hover:underline">
                  <ColorDot color={c.color} className="size-2" />
                  <span className="truncate">{c.name}</span>
                </Link>
                <span className={bar.over ? "text-negative" : ""}>
                  {formatBRL(c.spent)}
                  {cap !== null ? (
                    <span className="text-xs text-muted-foreground"> / {formatReais(cap)}</span>
                  ) : (
                    average > 0 && <span className="text-xs text-muted-foreground"> média {formatReais(average)}</span>
                  )}
                </span>
                <div aria-hidden className="relative col-span-2 h-1.5 rounded-full bg-bar-soft">
                  <span className={`block h-full rounded-full ${bar.over ? "bg-negative" : "bg-primary"}`} style={{ width: `${bar.fill}%` }} />
                  {bar.tick !== null && (
                    <span className="absolute -top-[3px] h-3 w-0.5 -translate-x-1/2 rounded-full bg-foreground/55" style={{ left: `${bar.tick}%` }} />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
