import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { DetailPanel, LoadingWithPanel } from "@/components/detail-panel";
import { listAccounts } from "@/features/accounts/queries";
import { listInstallmentPlansWithCard, listPlanInstallments, type InstallmentPlanWithCard } from "@/features/installments/queries";
import { RecurringActions, RecurringPanel, RecurringTitle } from "@/features/recurring/components/recurring-panel";
import { recurringOverview, timeline, yearTotals, type LateEntry } from "@/features/recurring/overview";
import { listOccurrenceCandidates, listRecurringExpenses, listRecurringSkips, type RecurringListItem } from "@/features/recurring/queries";
import { previewRecurringMatch } from "@/features/recurring/service";
import { listCategoryOptions } from "@/features/transactions/queries";
import { formatShortDate, formatYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";

export default function RecurringPage({ searchParams }: PageProps<"/recurring">) {
  return (
    <Suspense fallback={<LoadingWithPanel />}>
      <RecurringView searchParams={searchParams} />
    </Suspense>
  );
}

type Selection = { kind: "recurring"; id: string } | { kind: "plan"; key: string } | null;

function hrefFor(selection: Selection = null): string {
  if (!selection) return "/recurring";
  const params = new URLSearchParams(selection.kind === "recurring" ? { r: selection.id } : { p: selection.key });
  return `/recurring?${params}`;
}

const monthName = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;

/** "mai/27". */
const shortMonth = (date: IsoDate) => `${monthName(date.slice(0, 7)).slice(0, 3)}/${date.slice(2, 4)}`;

async function RecurringView({ searchParams }: Pick<PageProps<"/recurring">, "searchParams">) {
  await requireSession();
  const { r, p } = await searchParams;
  const today = todayInSaoPaulo();
  const [items, skipped, { review }, plans, accounts, categories] = await Promise.all([
    listRecurringExpenses(),
    listRecurringSkips(),
    previewRecurringMatch(),
    listInstallmentPlansWithCard(),
    listAccounts(),
    listCategoryOptions(),
  ]);
  const missing = review.flatMap((m) => (m.kind === "missing" ? [m] : []));
  const overview = recurringOverview(items, missing, skipped, today);
  const byEnd = [...plans].sort((a, b) => a.upcoming.at(-1)!.date.localeCompare(b.upcoming.at(-1)!.date));

  const selection: Selection =
    typeof r === "string" && items.some((i) => i.id === r)
      ? { kind: "recurring", id: r }
      : typeof p === "string" && plans.some((plan) => plan.key === p)
        ? { kind: "plan", key: p }
        : null;
  const selectedItem = selection?.kind === "recurring" ? items.find((i) => i.id === selection.id) : undefined;
  const selectedPlan = selection?.kind === "plan" ? plans.find((plan) => plan.key === selection.key) : undefined;
  const options = { accounts: accounts.map(({ id, name }) => ({ id, name })), categories };

  return (
    <div className="flex flex-col gap-8">
      <Summary overview={overview} plans={plans} month={today.slice(0, 7)} />
      <RecurringList overview={overview} selection={selection} />
      <InstallmentList plans={byEnd} categories={categories} selection={selection} />
      <DetailPanel
        title={
          selectedItem ? (
            <RecurringTitle item={selectedItem} />
          ) : (
            selectedPlan && <RecurringTitle item={{ name: selectedPlan.description, categoryColor: categories.find((c) => c.id === selectedPlan.categoryId)?.color ?? null }} />
          )
        }
        actions={selectedItem && <RecurringActions item={selectedItem} {...options} />}
        closeHref={hrefFor()}
        hint="Clique num recorrente para ver os meses e as transações; numa parcela para ver a compra."
      >
        {selection && (
          <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
            {selection.kind === "recurring" ? (
              <RecurringDetail
                item={items.find((i) => i.id === selection.id)!}
                late={overview.late.filter((l) => l.item.id === selection.id)}
                skipped={skipped.get(selection.id) ?? []}
                today={today}
              />
            ) : (
              <PlanDetail plan={selectedPlan!} categories={categories} today={today} />
            )}
          </Suspense>
        )}
      </DetailPanel>
    </div>
  );
}

/** A summary figure, light, with its muted suffix ("de R$ 432,48", "/mês"). */
function Figure({ cents, suffix }: { cents: number; suffix?: ReactNode }) {
  return (
    <p className="text-[32px] leading-none font-light tracking-[-0.03em] tabular-nums">
      <Money cents={cents} />
      {suffix && <span className="text-[15px] tracking-normal text-muted-foreground"> {suffix}</span>}
    </p>
  );
}

/** This month's recurring items paid against what they add up to, and the month's installments beside them. */
function Summary({ overview, plans, month }: { overview: ReturnType<typeof recurringOverview<RecurringListItem>>; plans: InstallmentPlanWithCard[]; month: YearMonth }) {
  const monthly = plans.reduce((s, p) => s + p.amount, 0);
  const cell = "flex flex-col gap-3.5 bg-card px-6 py-5";
  return (
    <section aria-label="Resumo do mês" className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2">
      <div className={cell}>
        <h2 className="text-[13px] text-muted-foreground">Pago em {monthName(month)}</h2>
        <Figure cents={overview.paid} suffix={<>de <Money cents={overview.expected} /></>} />
        <div aria-hidden className="h-[3px] rounded-full bg-bar-soft">
          <span className="block h-full rounded-full bg-positive" style={{ width: `${overview.expected > 0 ? Math.min(100, (overview.paid / overview.expected) * 100) : 0}%` }} />
        </div>
      </div>
      <div className={cell}>
        <h2 className="text-[13px] text-muted-foreground">Parcelas</h2>
        <Figure cents={monthly} suffix="/mês" />
      </div>
    </section>
  );
}

function SectionTitle({ id, title, count }: { id?: string; title: string; count: number }) {
  return (
    <h2 id={id} className="mb-1.5 px-3 text-sm font-normal">
      {title} <span className="text-muted-foreground tabular-nums">{count}</span>
    </h2>
  );
}

type MarkKind = "paid" | "late" | "pending";

/** 18px circle: filled green = paid this period; orange ring = didn't arrive; neutral ring = still to come. */
function Mark({ kind }: { kind: MarkKind }) {
  const style = kind === "paid" ? "border-[5px] border-positive-soft bg-positive" : kind === "late" ? "border-[1.5px] border-warning" : "border-[1.5px] border-input";
  const label = kind === "paid" ? "pago" : kind === "late" ? "não veio" : "a vir";
  return <span role="img" aria-label={label} className={`size-[18px] shrink-0 rounded-full ${style}`} />;
}

const rowClass = (selected: boolean) => `flex items-center gap-3.5 rounded-[10px] px-3 py-2.5 ${selected ? "bg-muted" : "hover:bg-muted"}`;

function RecurringRow({
  item,
  selection,
  mark,
  when,
  exception = false,
}: {
  item: RecurringListItem;
  selection: Selection;
  mark?: MarkKind;
  when: string;
  /** Shown in orange: the row's state is the exception ("não veio dia 5"). */
  exception?: boolean;
}) {
  const selected = selection?.kind === "recurring" && selection.id === item.id;
  return (
    <li>
      <Link href={hrefFor(selected ? null : { kind: "recurring", id: item.id })} scroll={false} aria-current={selected ? "true" : undefined} className={rowClass(selected)}>
        {mark && <Mark kind={mark} />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <ColorDot color={item.categoryColor} className="size-[7px]" />
            <span className="truncate">{item.name}</span>
          </span>
          <span className="truncate text-xs text-muted-foreground">{item.categoryName ?? item.accountName ?? "Sem categoria"}</span>
        </span>
        <span className={`shrink-0 text-right text-xs sm:w-28 ${exception ? "text-warning" : "text-muted-foreground"}`}>{when}</span>
        <span className="w-24 shrink-0 text-right tabular-nums">
          <Money cents={item.expectedAmount} />
        </span>
      </Link>
    </li>
  );
}

type Row = { item: RecurringListItem; mark: MarkKind; when: string; exception: boolean; sort: string };

const dayOf = (date: IsoDate) => `dia ${Number(date.slice(8, 10))}`;

/** One row per item: late periods first decide the mark ("não veio dia 5"), else this month's status. */
function rows(overview: ReturnType<typeof recurringOverview<RecurringListItem>>): Row[] {
  const lateOf = new Map<string, LateEntry<RecurringListItem>>();
  for (const l of overview.late) lateOf.set(l.item.id, l);
  const out = new Map<string, Row>();
  for (const l of lateOf.values()) {
    const when = l.item.cadence === "monthly" ? `não veio ${dayOf(l.expected)}` : `não veio em ${shortMonth(l.expected)}`;
    out.set(l.item.id, { item: l.item, mark: "late", when, exception: true, sort: l.expected.slice(8, 10) });
  }
  for (const { item, status } of overview.thisMonth) {
    if (out.has(item.id)) continue;
    const when =
      status.kind === "paid" ? dayOf(status.date) : status.kind === "skipped" ? "não teve" : status.kind === "due" && status.expected === todayInSaoPaulo() ? "hoje" : dayOf(status.expected);
    out.set(item.id, { item, mark: status.kind === "paid" ? "paid" : "pending", when, exception: false, sort: String(item.day).padStart(2, "0") });
  }
  return [...out.values()];
}

function RecurringList({ overview, selection }: { overview: ReturnType<typeof recurringOverview<RecurringListItem>>; selection: Selection }) {
  const current = rows(overview);
  const monthly = current.filter((r) => r.item.cadence === "monthly").sort((a, b) => a.sort.localeCompare(b.sort) || a.item.name.localeCompare(b.item.name));
  // Yearly: the ones due now (or late) first, then by their next date.
  const yearlyNow = current.filter((r) => r.item.cadence === "yearly");
  // A yearly item late from a past year is also waiting for its next date: one row.
  const future = overview.future.filter((f) => !yearlyNow.some((r) => r.item.id === f.item.id));
  const yearlyCount = yearlyNow.length + future.length;
  const { ended } = overview;
  if (monthly.length + yearlyCount + ended.length === 0) return <p className="px-3 text-sm text-muted-foreground">Nenhum recorrente ainda.</p>;
  return (
    <>
      {monthly.length > 0 && (
        <section aria-label="Mensais">
          <SectionTitle title="Mensais" count={monthly.length} />
          <ul className="flex flex-col gap-1">
            {monthly.map((r) => (
              <RecurringRow key={r.item.id} item={r.item} selection={selection} mark={r.mark} when={r.when} exception={r.exception} />
            ))}
          </ul>
        </section>
      )}
      {yearlyCount > 0 && (
        <section aria-label="Anuais">
          <SectionTitle title="Anuais" count={yearlyCount} />
          <ul className="flex flex-col gap-1">
            {yearlyNow.map((r) => (
              <RecurringRow key={r.item.id} item={r.item} selection={selection} mark={r.mark} when={r.when} exception={r.exception} />
            ))}
            {future.map(({ item, next }) => (
              <RecurringRow key={item.id} item={item} selection={selection} mark="pending" when={shortMonth(next)} />
            ))}
          </ul>
        </section>
      )}
      {ended.length > 0 && (
        <details className="group" open={selection?.kind === "recurring" && ended.some((i) => i.id === selection.id)}>
          <summary className="mb-1.5 flex cursor-pointer list-none items-center gap-1.5 px-3 text-sm">
            Encerrados <span className="text-muted-foreground tabular-nums">{ended.length}</span>
            <span aria-hidden className="text-faint transition-transform group-open:rotate-90">›</span>
          </summary>
          <ul className="flex flex-col gap-1 text-muted-foreground">
            {ended.map((item) => (
              <RecurringRow key={item.id} item={item} selection={selection} when={`até ${formatShortDate(item.endedAt!)}`} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** Purchases still being paid in installments, ending soonest first: the only list of installments. */
function InstallmentList({ plans, categories, selection }: { plans: InstallmentPlanWithCard[]; categories: { id: string; color: string }[]; selection: Selection }) {
  const colorOf = new Map(categories.map((c) => [c.id, c.color]));
  return (
    <section aria-labelledby="parcelas-title">
      <SectionTitle id="parcelas-title" title="Parcelas" count={plans.length} />
      {plans.length === 0 ? (
        <p className="px-3 text-sm text-muted-foreground">Nenhuma compra parcelada em andamento.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {plans.map((p) => {
            const selected = selection?.kind === "plan" && selection.key === p.key;
            const current = p.upcoming[0]!.number;
            return (
              <li key={p.key}>
                <Link href={hrefFor(selected ? null : { kind: "plan", key: p.key })} scroll={false} aria-current={selected ? "true" : undefined} className={rowClass(selected)}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <ColorDot color={p.categoryId ? colorOf.get(p.categoryId) : null} className="size-[7px]" />
                      <span className="truncate" title={p.description}>
                        {p.description}
                      </span>
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {current} de {p.total} · até {shortMonth(p.upcoming.at(-1)!.date)}
                    </span>
                  </span>
                  <Pills total={p.total} current={current} />
                  <span className="w-24 shrink-0 text-right tabular-nums">
                    <Money cents={p.amount} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** One pill per installment: paid, the current one in blue, the ones ahead. */
function Pills({ total, current }: { total: number; current: number }) {
  return (
    <span role="img" aria-label={`parcela ${current} de ${total}`} className="flex shrink-0 gap-[3px] max-sm:hidden">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-3.5 w-[5px] rounded-[3px] ${i + 1 < current ? "bg-bar-muted" : i + 1 === current ? "bg-primary" : "bg-bar-soft"}`} />
      ))}
    </span>
  );
}

async function RecurringDetail({
  item,
  late,
  skipped,
  today,
}: {
  item: RecurringListItem;
  late: ReturnType<typeof recurringOverview<RecurringListItem>>["late"];
  skipped: string[];
  today: IsoDate;
}) {
  const candidates = await Promise.all(late.map((l) => listOccurrenceCandidates(l.expected)));
  return (
    <RecurringPanel
      item={item}
      late={late.map(({ period, expected, amount, charges }, i) => ({ period, expected, amount, charges, candidates: candidates[i]! }))}
      timeline={timeline(item, new Set(late.map((l) => l.period)), skipped, today)}
      years={yearTotals(item.occurrences)}
      currentYear={today.slice(0, 4)}
    />
  );
}

async function PlanDetail({ plan, categories, today }: { plan: InstallmentPlanWithCard; categories: { id: string; name: string; color: string }[]; today: IsoDate }) {
  const seen = await listPlanInstallments(plan);
  const category = categories.find((c) => c.id === plan.categoryId);
  const numbers = Array.from({ length: plan.total }, (_, i) => i + 1);
  const dateOf = (n: number) => plan.upcoming.find((u) => u.number === n)?.date ?? seen.find((s) => s.number === n)?.date ?? null;
  const total = seen.reduce((s, i) => s - i.amount, 0) + plan.remainingAmount;
  const facts = [`Compra em ${formatShortDate(plan.purchaseDate)}/${plan.purchaseDate.slice(0, 4)}`, plan.account.name, category?.name].filter(Boolean);
  return (
    <div className="flex flex-col gap-8 text-sm">
      <div className="flex flex-col gap-2">
        <p className="text-[40px] leading-[1.05] font-light tracking-[-0.03em] tabular-nums">
          <Money cents={plan.amount} />
          <span className="ml-1.5 text-[15px] tracking-normal text-muted-foreground">/mês · {plan.total}×</span>
        </p>
        <p className="text-[13px] text-muted-foreground">{facts.join(" · ")}</p>
        <p className="text-[13px] text-muted-foreground tabular-nums">
          total <Money cents={total} /> · falta <Money cents={plan.remainingAmount} /> · termina {shortMonth(plan.upcoming.at(-1)!.date)}
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="text-[13px] text-muted-foreground">Parcelas</h3>
        <ol className="grid grid-cols-6 gap-1.5">
          {numbers.map((n) => {
            const date = dateOf(n);
            const state = n <= plan.lastNumber ? "seen" : n === plan.lastNumber + 1 ? "next" : "ahead";
            return (
              <li key={n} title={`parcela ${n}`} className="flex flex-col items-center gap-1.5">
                <span aria-hidden className={`h-7 w-full rounded-md ${state === "seen" ? "bg-bar-muted" : state === "next" ? "bg-primary" : "border border-input bg-sunken"}`} />
                <span className={`text-[11px] ${state === "next" ? "text-foreground" : "text-muted-foreground"}`}>
                  {date ? (date.startsWith(today.slice(0, 4)) ? monthName(date.slice(0, 7)).slice(0, 3) : shortMonth(date)) : n}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-muted-foreground">Parcela n conta no mês da compra + (n − 1). As que ainda não chegaram são previstas no valor da última.</p>
      </section>

      <section>
        <h3 className="flex items-baseline justify-between pb-2 text-[13px] text-muted-foreground">
          Já lançadas
          <Link href={`/accounts?card=${plan.accountId}`} className="hover:text-foreground">
            Ver faturas
          </Link>
        </h3>
        {seen.length === 0 ? (
          <p className="border-t border-divider pt-2.5 text-muted-foreground">Nenhuma parcela importada ainda.</p>
        ) : (
          <ul>
            {seen.map((s) => (
              <li key={s.id} className="flex items-center gap-3 border-t border-divider py-2.5 text-[13px]">
                <span className="shrink-0 text-muted-foreground tabular-nums">{formatShortDate(s.date)}</span>
                <span className="min-w-0 flex-1 truncate">
                  parcela {s.number} de {plan.total}
                </span>
                <span className="tabular-nums">
                  <Money cents={Math.abs(s.amount)} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
