import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { BigAmount } from "@/components/detail-panel";
import { PageStyle } from "@/components/page-style";
import { SpendChart } from "@/features/budget/components/spend-chart";
import { categoryAverages, getCategoryMonth, getDailySpent, type CategoryMonthData } from "@/features/budget/queries";
import { categoryBar } from "@/features/categories/bar";
import { getCashFlow } from "@/features/cash-flow/queries";
import { getGoalsOverview, listGoalOptions, type GoalsOverview } from "@/features/goals/queries";
import { listAccounts } from "@/features/accounts/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { ReviewCard } from "@/features/review/components/review-card";
import { getReview } from "@/features/review/queries";
import { REVIEW_PAGE_SIZE, reviewPageHref } from "@/features/review/review-page";
import type { PanelOptions } from "@/features/transactions/components/transaction-panel";
import { countReviewTransactions, listCategoryOptions, listReviewPage, listUnreviewedIds } from "@/features/transactions/queries";
import { addDays, currentYearMonth, isValidYearMonth, monthRange, todayInSaoPaulo, formatShortDate, type IsoDate, type YearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <HomeView searchParams={searchParams} />
    </Suspense>
  );
}

const UPCOMING_DAYS = 14;
const TOP_CATEGORIES = 5;
/** As many as markReviewed takes at once. */
const MAX_PENDING_IDS = 1000;

const budgetHref = (month: YearMonth) => `/categories?m=${month}`;


/** An index of cards, each linking to its screen. Today only: other months live in Categorias. */
async function HomeView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const { m, revisar } = await searchParams;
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
  const pending = await countReviewTransactions(questionIds);
  const lastPage = Math.max(1, Math.ceil(pending / REVIEW_PAGE_SIZE));
  const asked = Number(revisar);
  const page = Number.isInteger(asked) && asked > 1 ? asked : 1;
  // Past the end once the last page is cleared.
  if (page > lastPage) redirect(reviewPageHref(lastPage));
  const [reviewRows, pendingIds, categories, projects, goalOptions, accounts] = await Promise.all([
    listReviewPage(questionIds, REVIEW_PAGE_SIZE, (page - 1) * REVIEW_PAGE_SIZE),
    listUnreviewedIds(MAX_PENDING_IDS),
    listCategoryOptions(),
    listProjectOptions(),
    listGoalOptions(),
    listAccounts(),
  ]);
  const options: PanelOptions = { categories, projects, goals: goalOptions, accounts: accounts.map(({ id, name }) => ({ id, name })) };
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
      {/* The cards take the whole width; the panel opens over them. */}
      <PageStyle css={`[data-slot="sidebar-inset"] > main { max-width: none; }`} />
      <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        {/* Two columns from lg; below it the columns dissolve and the phone order puts the month and A revisar first. */}
        <div className="grid gap-4 max-lg:contents">
          <SpentCard data={data} daily={daily.slice(0, day)} days={days} className="max-lg:order-1" />
          <ReviewSection className="max-lg:order-2">
            {pending > 0 ? (
              <ReviewCard key={page} rows={reviewRows} questions={questions} options={options} page={page} total={pending} pendingIds={pendingIds} />
            ) : (
              <p className="px-5 pb-4 text-sm text-muted-foreground">Nenhuma transação para revisar.</p>
            )}
          </ReviewSection>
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

/** `X restantes de Y orçados` and the spending accumulated against the pace: every month starts from zero. */
function SpentCard({
  data,
  daily,
  days,
  className,
}: {
  data: CategoryMonthData;
  daily: number[];
  days: number;
  className?: string;
}) {
  const { budget, spent, left } = data.totals;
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
        <div className="text-center">
          <div className="flex items-baseline justify-center gap-2">
            <BigAmount cents={Math.abs(left)} className={left < 0 ? "text-negative" : ""} />
            <span className="text-xl text-muted-foreground">{left < 0 ? "acima" : "restantes"}</span>
          </div>
          <p className="text-[13px] text-muted-foreground tabular-nums">de <Money cents={budget} /> orçados</p>
        </div>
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
              <dd className="text-lg font-medium"><Money cents={savedThisMonth} /></dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">falta no mês</dt>
              <dd className="text-lg font-medium"><Money cents={missingThisMonth} /></dd>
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
                    R$ <Money cents={goal.saved} format="reais" />
                    <span className="text-xs text-muted-foreground"> / <Money cents={goal.targetAmount} format="reais" /></span>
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

/** The frame of A revisar: its rows, footer and panel are the client card. */
function ReviewSection({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section aria-label="A revisar" className={`card overflow-hidden border-[color-mix(in_oklch,var(--primary)_35%,var(--border))] p-0 ${className ?? ""}`}>
      <h2 className="flex items-baseline justify-between gap-2 px-5 pt-4 pb-3 text-[13px] font-medium text-soft">
        A revisar
        <Link href="/transactions" className="text-xs font-normal text-muted-foreground hover:text-primary">
          Transações ›
        </Link>
      </h2>
      {children}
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
            <span className={item.bill ? "font-medium" : ""}><Money cents={item.amount} /></span>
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
                  <Money cents={c.spent} />
                  {cap !== null ? (
                    <span className="text-xs text-muted-foreground"> / <Money cents={cap} format="reais" /></span>
                  ) : (
                    average > 0 && <span className="text-xs text-muted-foreground"> média <Money cents={average} format="reais" /></span>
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
