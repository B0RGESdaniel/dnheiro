import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { ColorPill } from "@/components/color-pill";
import { PageStyle } from "@/components/page-style";
import { SpendChart } from "@/features/budget/components/spend-chart";
import { categoryAverages, getCategoryMonth, getDailySpent, listMonthIncome, type CategoryMonthData, type IncomeItem } from "@/features/budget/queries";
import { categoryBar } from "@/features/categories/bar";
import { getCashFlow } from "@/features/cash-flow/queries";
import { listGoalOptions } from "@/features/goals/queries";
import { listAccounts } from "@/features/accounts/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { ReviewCard } from "@/features/review/components/review-card";
import { getReview } from "@/features/review/queries";
import { REVIEW_PAGE_SIZE, reviewPageHref } from "@/features/review/review-page";
import type { PanelOptions } from "@/features/transactions/components/transaction-panel";
import { countReviewTransactions, listCategoryOptions, listReviewPage, listUnreviewedIds } from "@/features/transactions/queries";
import { addDays, currentYearMonth, isValidYearMonth, monthRange, todayInSaoPaulo, formatShortDate, formatYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";
import { HomeSkeleton } from "@/components/page-skeleton";

export default function HomePage({ searchParams }: PageProps<"/">) {
  // The frame stays outside Suspense: the loading state already sits where the cards will.
  return (
    <div className="mx-auto max-w-[1600px]">
      <PageStyle css={`[data-slot="sidebar-inset"] > main { max-width: none; }`} />
      <Suspense fallback={<HomeSkeleton />}>
        <HomeView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const UPCOMING_DAYS = 14;
const TOP_CATEGORIES = 5;
const INCOME_ROWS = 6;
/** As many as markReviewed takes at once. */
const MAX_PENDING_IDS = 1000;

const budgetHref = (month: YearMonth) => `/categories?m=${month}`;


/** Cards linking to their screens. Today only: other months live in Categorias. */
async function HomeView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const { m, revisar } = await searchParams;
  const month = currentYearMonth();
  // Links from when the Início browsed months.
  if (typeof m === "string" && isValidYearMonth(m) && m !== month) redirect(budgetHref(m));
  const today = todayInSaoPaulo();
  const until = addDays(today, UPCOMING_DAYS);
  const [data, averages, daily, { questions }, flow, income] = await Promise.all([
    getCategoryMonth(month),
    categoryAverages(),
    getDailySpent(month),
    getReview(),
    getCashFlow(until),
    listMonthIncome(month, INCOME_ROWS),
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
        // A bill's label already names its card.
        account: bill ? null : (e.account?.name ?? null),
        category: e.category ?? null,
        late: e.late,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  return (
    <>
      {/* Two columns of cards: the month and A revisar on the left, categories and upcoming on the right. On the phone the columns dissolve into one stack in that order. */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_500px] 2xl:grid-cols-[minmax(0,1fr)_620px] lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <SpentCell data={data} daily={daily.slice(0, day)} days={days} />
          <section aria-label="A revisar" className="overflow-hidden rounded-2xl border border-border bg-card pt-5 lg:pt-6">
            <CellTitle title="A revisar" count={pending} link={{ href: "/transactions", label: "Transações" }} className="px-5 pb-3.5 lg:px-7" />
            {pending > 0 ? (
              <ReviewCard key={page} rows={reviewRows} questions={questions} options={options} page={page} total={pending} pendingIds={pendingIds} />
            ) : (
              <p className="px-5 pb-6 text-sm text-muted-foreground lg:px-7">Nenhuma transação para revisar.</p>
            )}
          </section>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <CategoriesCell data={data} averages={averages} />
          <Cell>
            <CellTitle title="Próximas cobranças" link={{ href: "/recurring", label: "Recorrentes" }} />
            <UpcomingList items={upcoming} until={until} />
          </Cell>
          <IncomeCell month={month} total={data.totals.income} items={income} />
        </div>
      </div>
    </>
  );
}

const daysIn = (month: YearMonth) => Number(addDays(monthRange(month).end, -1).slice(8, 10));

/** A card of the page. */
function Cell({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={`rounded-2xl border border-border bg-card p-5 lg:px-7 lg:py-6 ${className ?? ""}`}>{children}</section>;
}

function CellTitle({ title, count, link, className }: { title: string; count?: number; link?: { href: string; label: string }; className?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-2 ${className ?? ""}`}>
      <h2 className="text-[15px] font-normal">
        {title}
        {count !== undefined && <span className="ml-1.5 text-muted-foreground tabular-nums">{count}</span>}
      </h2>
      {link && (
        <Link href={link.href} className="flex items-center gap-0.5 text-[13px] text-muted-foreground hover:text-foreground">
          {link.label}
          <ChevronRight aria-hidden className="size-3.5" />
        </Link>
      )}
    </div>
  );
}

/** A figure in light weight, through Money (privacy mode keeps its size). */
function Figure({ cents, className }: { cents: number; className?: string }) {
  return (
    <span className={`font-light tabular-nums ${className ?? ""}`}>
      <Money cents={cents} />
    </span>
  );
}

/** `X restantes de Y orçados` and the spending accumulated against the pace. */
function SpentCell({ data, daily, days, className }: { data: CategoryMonthData; daily: number[]; days: number; className?: string }) {
  const { budget, spent, left } = data.totals;
  const over = left < 0;
  const link = { href: budgetHref(data.month), label: "Categorias" };
  return (
    <section aria-label="Gasto do mês" className={`lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:px-7 lg:pt-6 lg:pb-6 ${className ?? ""}`}>
      <CellTitle title="Gasto do mês" link={link} />
      <div className="mt-3 flex flex-col gap-1.5 lg:mt-4">
        <div className="flex items-baseline gap-2">
          <Figure cents={budget === 0 ? spent : Math.abs(left)} className={`text-[44px] leading-none tracking-[-0.035em] lg:text-[56px] ${over ? "text-negative" : ""}`} />
          {budget > 0 && <span className="text-xl text-muted-foreground">{over ? "acima" : "restantes"}</span>}
        </div>
        {budget === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            gasto no mês ·{" "}
            <Link href={link.href} className="text-primary hover:underline">
              Defina orçamentos em Categorias
            </Link>
          </p>
        ) : (
          <p className="text-[13px] text-muted-foreground tabular-nums">
            de <Money cents={budget} /> orçados
          </p>
        )}
        </div>
      <SpendChart daily={daily} days={days} budget={budget} monthShort={formatYearMonth(data.month).slice(0, 3)} />
    </section>
  );
}

type UpcomingItem = { date: IsoDate; label: string; amount: number; bill: boolean; href: string | null; account: string | null; category: { name: string; color: string | null } | null; late: boolean };

function UpcomingList({ items, until }: { items: UpcomingItem[]; until: IsoDate }) {
  if (items.length === 0) return <p className="mt-3.5 pb-3 text-sm text-muted-foreground">Nada vence até {formatShortDate(until)}.</p>;
  return (
    <ul className="mt-3.5 text-sm tabular-nums">
      {items.map((item, i) => {
        const label = (
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate">{item.label}</span>
            {item.account && <span className="shrink-0 text-xs text-muted-foreground">{item.account}</span>}
            {item.category && (
              <span className="flex min-w-0 shrink text-xs">
                <ColorPill color={item.category.color}>{item.category.name}</ColorPill>
              </span>
            )}
            {item.late && <span className="rounded-md bg-negative-soft px-1.5 py-0.5 text-xs text-negative">atrasado</span>}
          </span>
        );
        return (
          <li key={i} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-x-3 border-t border-divider py-2.5">
            <span className="text-xs text-muted-foreground">{formatShortDate(item.date)}</span>
            {item.href ? (
              <Link href={item.href} className="min-w-0 hover:underline">
                {label}
              </Link>
            ) : (
              label
            )}
            <span className="font-medium"><Money cents={item.amount} /></span>
          </li>
        );
      })}
    </ul>
  );
}

/** The month's income (cash basis) and its latest entries; a dot for the tag, when there is one. */
function IncomeCell({ month, total, items }: { month: YearMonth; total: number; items: IncomeItem[] }) {
  return (
    <Cell>
      <CellTitle title="Entradas do mês" link={{ href: `/transactions?${new URLSearchParams({ m: month, kind: "income" })}`, label: "Transações" }} />
      <Figure cents={total} className={`mt-4 block text-[36px] leading-none tracking-[-0.035em] ${total > 0 ? "text-positive" : "text-muted-foreground"}`} />
      {items.length === 0 ? (
        <p className="mt-3.5 pb-3 text-sm text-muted-foreground">Nenhuma entrada ainda.</p>
      ) : (
        <ul className="mt-3.5 text-sm tabular-nums">
          {items.map((item) => (
            <li key={item.id} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-x-3 border-t border-divider py-2.5">
              <span className="text-xs text-muted-foreground">{formatShortDate(item.date)}</span>
              <span className="flex min-w-0 items-center gap-2">
                {item.tagColor && <ColorDot color={item.tagColor} className="size-[7px]" />}
                <span className="truncate">{item.description}</span>
              </span>
              <span className="font-medium text-positive"><Money cents={item.amount} /></span>
            </li>
          ))}
        </ul>
      )}
    </Cell>
  );
}

/** The month's biggest categories; the bar's color is the budget status, not the category. */
function CategoriesCell({ data, averages, className }: { data: CategoryMonthData; averages: Map<string | null, number>; className?: string }) {
  const top = [...data.groups.flatMap((g) => g.categories), ...data.ungrouped]
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, TOP_CATEGORIES);
  const max = Math.max(1, ...top.map((c) => c.spent));
  return (
    <Cell className={className}>
      <CellTitle title="Categorias" link={{ href: budgetHref(data.month), label: "Ver todas" }} />
      {top.length === 0 ? (
        <p className="mt-5 text-sm text-muted-foreground">Nenhum gasto ainda.</p>
      ) : (
        <ul className="mt-5 flex flex-col gap-[18px] text-sm tabular-nums">
          {top.map((c) => {
            const cap = c.budget?.amount ?? null;
            const average = averages.get(c.id) ?? 0;
            const bar = categoryBar({ spent: c.spent, cap, average }, max);
            const tone = cap === null ? "bg-primary" : bar.over ? "bg-negative" : bar.near ? "bg-warning" : "bg-positive";
            return (
              <li key={c.id} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/transactions?${new URLSearchParams({ m: data.month, category: c.id })}`} className="flex min-w-0 items-center gap-2 hover:underline">
                    <ColorDot color={c.color} className="size-[7px]" />
                    <span className="truncate">{c.name}</span>
                  </Link>
                  <span className="shrink-0 text-sm">
                    <span className={`font-medium ${bar.over ? "text-negative" : ""}`}>
                      <Money cents={c.spent} />
                    </span>
                    {cap !== null ? (
                      <span className="text-muted-foreground"> / <Money cents={cap} format="reais" /></span>
                    ) : (
                      average > 0 && <span className="text-muted-foreground"> média <Money cents={average} format="reais" /></span>
                    )}
                  </span>
                </div>
                <div aria-hidden className="relative h-1.5 rounded-full bg-bar-soft">
                  <span className={`block h-full rounded-full ${tone}`} style={{ width: `${bar.fill}%` }} />
                  {bar.tick !== null && (
                    <span className="absolute -top-[3px] h-3 w-0.5 -translate-x-1/2 rounded-full bg-foreground/55" style={{ left: `${bar.tick}%` }} />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Cell>
  );
}
