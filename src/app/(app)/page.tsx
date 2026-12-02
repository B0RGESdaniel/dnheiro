import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { BigAmount } from "@/components/detail-panel";
import { SpendChart } from "@/features/budget/components/spend-chart";
import { categoryAverages, getCategoryMonth, getDailySpent, type CategoryMonthData } from "@/features/budget/queries";
import { categoryBar } from "@/features/categories/bar";
import { getCashFlow } from "@/features/cash-flow/queries";
import { getGoalsOverview, type GoalsOverview } from "@/features/goals/queries";
import { getReview } from "@/features/review/queries";
import { countReviewTransactions, listReviewPreview, type TransactionListItem } from "@/features/transactions/queries";
import { addDays, currentYearMonth, isValidYearMonth, monthRange, todayInSaoPaulo, formatShortDate, type IsoDate, type YearMonth } from "@/lib/dates";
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
const REVIEW_PREVIEW = 3;

const budgetHref = (month: YearMonth) => `/categories?m=${month}`;

const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** An index of cards, each linking to its screen. Today only: other months live in Categorias. */
async function HomeView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const month = currentYearMonth();
  // Links from when the Início browsed months.
  if (typeof m === "string" && isValidYearMonth(m) && m !== month) redirect(budgetHref(m));
  const today = todayInSaoPaulo();
  const until = addDays(today, UPCOMING_DAYS);
  const [data, goals, averages, daily, { questions }, flow] = await Promise.all([
    getCategoryMonth(month),
    getGoalsOverview(),
    categoryAverages(),
    getDailySpent(month),
    getReview(),
    getCashFlow(until),
  ]);
  const questionIds = Object.keys(questions);
  const [pending, preview] = await Promise.all([countReviewTransactions(questionIds), listReviewPreview(questionIds, REVIEW_PREVIEW)]);
  const days = daysIn(month);
  const day = Number(today.slice(8, 10));
  const upcoming: UpcomingItem[] = flow.events
    .map((e) => {
      const bill = e.kind === "bill" || e.kind === "open-bill" || e.kind === "future-bill";
      return {
        date: e.date,
        label: e.label,
        // Positive = going out.
        amount: -e.amount,
        bill,
        href: bill && e.account ? `/accounts?card=${e.account.id}` : null,
        color: e.account?.color ?? null,
        late: e.late,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl font-semibold">Início</h1>
        <p className="text-sm text-muted-foreground">{longDate.format(new Date(`${today}T12:00:00Z`))}</p>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        {/* Two columns from lg; below it the columns dissolve and the phone order puts the month and Revisão first. */}
        <div className="grid gap-4 max-lg:contents">
          <SpentCard data={data} daily={daily.slice(0, day)} days={days} daysLeft={days - day} className="max-lg:order-1" />
          {pending > 0 && <ReviewCard count={pending} rows={preview} questions={questions} className="max-lg:order-2" />}
        </div>
        <div className="grid gap-4 max-lg:contents">
          <GoalsCard goals={goals} className="max-lg:order-4" />
          <CategoriesCard data={data} averages={averages} className="max-lg:order-5" />
          <Card title="Próximas 2 semanas" link={{ href: "/recurring", label: "Recorrentes" }} className="max-lg:order-3">
            <UpcomingList items={upcoming} until={until} />
          </Card>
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

/** `X restam de Y orçados` and the spending accumulated against the pace: every month starts from zero. */
function SpentCard({
  data,
  daily,
  days,
  daysLeft,
  className,
}: {
  data: CategoryMonthData;
  daily: number[];
  days: number;
  daysLeft: number;
  className?: string;
}) {
  const { budget, spent, left } = data.totals;
  const remaining = daysLeft === 0 ? "último dia do mês" : `${daysLeft} ${daysLeft === 1 ? "dia" : "dias"} até o fim do mês`;
  const link = { href: budgetHref(data.month), label: "Categorias" };
  return (
    <Card title="Gasto do mês" link={link} className={className}>
      {budget === 0 ? (
        <>
          <BigAmount cents={spent} />
          <p className="text-[13px] text-muted-foreground tabular-nums">
            gasto no mês ·{" "}
            <Link href={link.href} className="text-primary hover:underline">
              Defina orçamentos em Categorias ›
            </Link>
          </p>
        </>
      ) : (
        <>
          <BigAmount cents={Math.abs(left)} className={left < 0 ? "text-negative" : ""} />
          <p className="text-[13px] text-muted-foreground tabular-nums">
            {left < 0 ? "acima dos" : "restam de"} {formatBRL(budget)} orçados · gasto {formatBRL(spent)} · {remaining}
          </p>
        </>
      )}
      <SpendChart daily={daily} days={days} budget={budget} />
    </Card>
  );
}

/** Saved this month against what the goals ask, and each goal's way to its target. */
function GoalsCard({ goals, className }: { goals: GoalsOverview; className?: string }) {
  const { savedThisMonth, missingThisMonth } = goals.totals;
  const shown = goals.goals.filter((g) => g.state !== "archived");
  return (
    <Card title="Metas" link={{ href: "/goals", label: "Metas" }} className={className}>
      {shown.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhuma meta.</p>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-3 tabular-nums">
            <div>
              <dt className="text-xs text-muted-foreground">guardado no mês</dt>
              <dd className="text-lg font-medium">{formatBRL(savedThisMonth)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">falta no mês</dt>
              <dd className="text-lg font-medium">{formatBRL(missingThisMonth)}</dd>
            </div>
          </dl>
          <ul className="mt-2 divide-y divide-divider text-sm tabular-nums">
            {shown.map((goal) => (
              <li key={goal.id} className="py-2.5">
                <Link href={`/goals?g=${goal.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 hover:[&_.name]:underline">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ColorDot color={goal.color} className="size-2" />
                    <span className="name truncate">{goal.name}</span>
                    {goal.state === "ready" && <span className="rounded-full bg-positive-soft px-1.5 text-[11px] text-positive">pronta</span>}
                  </span>
                  <span>
                    R$ {formatReais(goal.saved)}
                    <span className="text-xs text-muted-foreground"> / {formatReais(goal.targetAmount)}</span>
                  </span>
                  <span aria-hidden className="col-span-2 block h-1.5 overflow-hidden rounded-full bg-bar-soft">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${goal.targetAmount > 0 ? Math.min(100, (goal.saved / goal.targetAmount) * 100) : 0}%` }}
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** How many wait in Revisão and the first of them; questions come first. */
function ReviewCard({
  count,
  rows,
  questions,
  className,
}: {
  count: number;
  rows: TransactionListItem[];
  questions: Record<string, unknown[]>;
  className?: string;
}) {
  const asked = Object.keys(questions).length;
  return (
    <section aria-label="A revisar" className={`card border-[color-mix(in_oklch,var(--primary)_35%,var(--border))] ${className ?? ""}`}>
      <h2 className="flex items-baseline justify-between gap-2 text-[13px] font-medium text-soft">
        A revisar
        <Link href="/transactions?tab=review" className="text-xs font-normal text-muted-foreground hover:text-primary">
          Revisão ›
        </Link>
      </h2>
      <p className="mt-2 text-[22px] font-medium tabular-nums">
        {count}{" "}
        <span className="text-[13px] font-normal text-muted-foreground">
          {count === 1 ? "transação" : "transações"}
          {asked > 0 && ` · ${asked} com pergunta`}
        </span>
      </p>
      <ul className="mt-1 divide-y divide-divider text-sm tabular-nums">
        {rows.map((tx) => (
          <li key={tx.id}>
            <Link href="/transactions?tab=review" className="grid grid-cols-[3.25rem_1fr_auto] items-center gap-x-2.5 py-2 hover:[&_.name]:underline">
              <span className="text-xs text-muted-foreground">{formatShortDate(tx.date)}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="name truncate">{tx.description}</span>
                {questions[tx.id] && <span className="shrink-0 rounded-full bg-brand-soft px-1.5 text-[11px] text-primary">pergunta</span>}
              </span>
              <span className={tx.amount > 0 ? "text-positive" : ""}>{formatBRL(tx.amount)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

type UpcomingItem = { date: IsoDate; label: string; amount: number; bill: boolean; href: string | null; color: string | null; late: boolean };

function UpcomingList({ items, until }: { items: UpcomingItem[]; until: IsoDate }) {
  if (items.length === 0) return <p className="mt-3 text-sm text-muted-foreground">Nada vence até {formatShortDate(until)}.</p>;
  return (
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
            <span className={item.bill ? "font-medium" : ""}>{formatBRL(item.amount)}</span>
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
    <Card title="Top categorias" link={{ href: budgetHref(data.month), label: "Categorias" }} className={className}>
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
