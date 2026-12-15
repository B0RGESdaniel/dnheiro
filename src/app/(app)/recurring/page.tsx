import { EmptyState } from "@/components/empty-state";
import { Check } from "lucide-react";
import Link from "next/link";
import { AccountName } from "@/features/accounts/components/account-name";
import { Suspense } from "react";
import { ColorPill } from "@/components/color-pill";
import { GaugeSummary } from "@/components/gauge-summary";
import { SummarySwitch } from "@/components/summary-switch";
import { DetailPanel, LoadingWithPanel, PanelFigure, PanelNote, PanelProp, PanelProps, PanelSection, PanelTop, PanelTxRows, PropValue } from "@/components/detail-panel";
import { listAccounts } from "@/features/accounts/queries";
import { installmentProgress } from "@/features/installments/installments";
import { listInstallmentPlansWithCard, listPlanInstallments, type InstallmentPlanWithCard } from "@/features/installments/queries";
import { RecurringActions, RecurringPanel } from "@/features/recurring/components/recurring-panel";
import { recurringOverview, timeline, yearTotals, type LateEntry } from "@/features/recurring/overview";
import { listOccurrenceCandidates, listRecurringExpenses, listRecurringReview, listRecurringSkips, type RecurringListItem } from "@/features/recurring/queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import { formatShortDate, formatYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";
import { RowsSkeleton } from "@/components/page-skeleton";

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
  const [items, skipped, review, plans, accounts, categories] = await Promise.all([
    listRecurringExpenses(),
    listRecurringSkips(),
    listRecurringReview(),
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
    <div className="flex flex-col gap-11">
      <Summary overview={overview} plans={plans} month={today.slice(0, 7)} />
      <RecurringList overview={overview} selection={selection} />
      <InstallmentList plans={byEnd} categories={categories} selection={selection} />
      <DetailPanel
        title={selectedItem ? (selectedItem.cadence === "monthly" ? "Recorrente mensal" : "Recorrente anual") : selectedPlan && "Parcelamento"}
        actions={selectedItem && <RecurringActions item={selectedItem} {...options} />}
        closeHref={hrefFor()}
        hint="Clique num recorrente para ver os meses e as transações; numa parcela para ver a compra."
      >
        {selection && (
          <Suspense fallback={<RowsSkeleton count={4} />}>
            {selection.kind === "recurring" ? (
              <RecurringDetail
                item={items.find((i) => i.id === selection.id)!}
                late={overview.late.filter((l) => l.item.id === selection.id)}
                skipped={skipped.get(selection.id) ?? []}
                today={today}
                categories={categories}
                accounts={options.accounts}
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

/** Recorrentes: paid this month against what's expected. Parcelas: this month's installments, and what's still to pay. */
function Summary({ overview, plans, month }: { overview: ReturnType<typeof recurringOverview<RecurringListItem>>; plans: InstallmentPlanWithCard[]; month: YearMonth }) {
  const installments = installmentProgress(plans);
  return (
    <SummarySwitch
      label="Resumo do mês"
      views={[
        {
          label: "Recorrentes",
          content: (
            <GaugeSummary
              label="Recorrentes pagos"
              left={{ cents: overview.paid, label: `pago em ${monthName(month)}` }}
              right={{ cents: overview.expected, label: "esperado no mês" }}
              fill={overview.expected > 0 ? (overview.paid / overview.expected) * 100 : 0}
            />
          ),
        },
        {
          label: "Parcelas",
          content: (
            <GaugeSummary
              label="Parcelas pagas"
              left={{ cents: installments.monthly, label: `parcelas de ${monthName(month)}` }}
              right={{ cents: installments.remaining, label: "falta pagar" }}
              fill={installments.paid + installments.remaining > 0 ? (installments.paid / (installments.paid + installments.remaining)) * 100 : 0}
            />
          ),
        },
      ]}
    />
  );
}

/** Like Categorias: one line per item, columns labelled in the section's header row. */
// On the phone two lines: the name and the amount, then the category and the details (PhoneSub) under them.
const REC_ROW = "relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_7rem_6.5rem]";
const PLAN_ROW = "relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_9rem_5rem_6.5rem]";
/** The amount stays on the name's line on the phone. */
const AMOUNT_CELL = "text-right font-semibold max-sm:col-start-2 max-sm:row-start-1";
/** The second line on the phone: the whole width, under the name. */
const PHONE_SUB = "max-sm:col-span-2 max-sm:row-start-2 max-sm:justify-start";
const rowClass = (grid: string, selected: boolean) => `${grid} px-3 py-2.5 ${selected ? "bg-brand-soft" : "hover:bg-sunken"}`;

/** The section title and, from sm, its column labels (the phone's two-line rows have no columns). */
function SectionHead({ id, grid, title, count, columns }: { id?: string; grid: string; title: string; count: number; columns: { label: string }[] }) {
  return (
    <div className={`${grid} px-3 pb-3`}>
      <h3 id={id} className="t-section">
        {title} <span className="text-muted-foreground">{count}</span>
      </h3>
      {columns.map((c) => (
        <span key={c.label} className="text-right text-xs text-muted-foreground max-sm:hidden">
          {c.label}
        </span>
      ))}
    </div>
  );
}

/** Name and category on one line; the name gives way first. */
function NameCell({ name, category }: { name: string; category: { name: string; color: string | null } | null }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate" title={name}>
        {name}
      </span>
      {category && (
        <span className="flex max-w-[45%] min-w-0 shrink-0 text-xs max-sm:hidden">
          <ColorPill color={category.color}>{category.name}</ColorPill>
        </span>
      )}
    </span>
  );
}

/** The category on the phone's second line; from sm it sits beside the name (NameCell). */
function PhonePill({ category }: { category: { name: string; color: string | null } | null }) {
  if (!category) return null;
  return (
    <span className="flex max-w-[50%] min-w-0 shrink-0 text-xs sm:hidden">
      <ColorPill color={category.color}>{category.name}</ColorPill>
    </span>
  );
}

function RecurringRow({
  item,
  selection,
  paid = false,
  when,
  exception = false,
}: {
  item: RecurringListItem;
  selection: Selection;
  /** Paid this period: a green check before the day. */
  paid?: boolean;
  when: string;
  /** Shown in orange: the row's state is the exception ("atrasado"). */
  exception?: boolean;
}) {
  const selected = selection?.kind === "recurring" && selection.id === item.id;
  return (
    <li>
      <Link href={hrefFor(selected ? null : { kind: "recurring", id: item.id })} scroll={false} aria-current={selected ? "true" : undefined} className={rowClass(REC_ROW, selected)}>
        <NameCell name={item.name} category={item.categoryName ? { name: item.categoryName, color: item.categoryColor } : null} />
        <span className={`flex min-w-0 items-center justify-end gap-1 text-caption ${PHONE_SUB} ${exception ? "text-warning" : "text-muted-foreground"}`}>
          <PhonePill category={item.categoryName ? { name: item.categoryName, color: item.categoryColor } : null} />
          {paid && <Check role="img" aria-label="pago" strokeWidth={2.5} className="size-3.5 shrink-0 text-positive" />}
          {when}
        </span>
        <span className={AMOUNT_CELL}>
          <Money cents={item.expectedAmount} format="amount" />
        </span>
      </Link>
    </li>
  );
}

type Row = { item: RecurringListItem; paid: boolean; when: string; exception: boolean; sort: string };

const dayOf = (date: IsoDate) => `dia ${Number(date.slice(8, 10))}`;

/** One row per item: a late period makes it "atrasado", else this month's status. */
function rows(overview: ReturnType<typeof recurringOverview<RecurringListItem>>): Row[] {
  const lateOf = new Map<string, LateEntry<RecurringListItem>>();
  for (const l of overview.late) lateOf.set(l.item.id, l);
  const out = new Map<string, Row>();
  for (const l of lateOf.values()) {
    out.set(l.item.id, { item: l.item, paid: false, when: "atrasado", exception: true, sort: l.expected.slice(8, 10) });
  }
  for (const { item, status } of overview.thisMonth) {
    if (out.has(item.id)) continue;
    const when =
      status.kind === "paid" ? dayOf(status.date) : status.kind === "skipped" ? "não teve" : status.kind === "due" && status.expected === todayInSaoPaulo() ? "hoje" : dayOf(status.expected);
    out.set(item.id, { item, paid: status.kind === "paid", when, exception: false, sort: String(item.day).padStart(2, "0") });
  }
  return [...out.values()];
}

const REC_COLUMNS = [{ label: "Quando" }, { label: "Valor" }];

function RecurringList({ overview, selection }: { overview: ReturnType<typeof recurringOverview<RecurringListItem>>; selection: Selection }) {
  const current = rows(overview);
  const monthly = current.filter((r) => r.item.cadence === "monthly").sort((a, b) => a.sort.localeCompare(b.sort) || a.item.name.localeCompare(b.item.name));
  // Yearly: the ones due now (or late) first, then by their next date.
  const yearlyNow = current.filter((r) => r.item.cadence === "yearly");
  // A yearly item late from a past year is also waiting for its next date: one row.
  const future = overview.future.filter((f) => !yearlyNow.some((r) => r.item.id === f.item.id));
  const yearlyCount = yearlyNow.length + future.length;
  const { ended } = overview;
  if (monthly.length + yearlyCount + ended.length === 0) return <EmptyState className="px-3">Nenhum recorrente ainda.</EmptyState>;
  return (
    <>
      {monthly.length > 0 && (
        <section aria-label="Mensais" className="flat text-row text-sm tabular-nums">
          <SectionHead grid={REC_ROW} title="Mensais" count={monthly.length} columns={REC_COLUMNS} />
          <ul>
            {monthly.map((r) => (
              <RecurringRow key={r.item.id} item={r.item} selection={selection} paid={r.paid} when={r.when} exception={r.exception} />
            ))}
          </ul>
        </section>
      )}
      {yearlyCount > 0 && (
        <section aria-label="Anuais" className="flat text-row text-sm tabular-nums">
          <SectionHead grid={REC_ROW} title="Anuais" count={yearlyCount} columns={REC_COLUMNS} />
          <ul>
            {yearlyNow.map((r) => (
              <RecurringRow key={r.item.id} item={r.item} selection={selection} paid={r.paid} when={r.when} exception={r.exception} />
            ))}
            {future.map(({ item, next }) => (
              <RecurringRow key={item.id} item={item} selection={selection} when={shortMonth(next)} />
            ))}
          </ul>
        </section>
      )}
      {ended.length > 0 && (
        <details className="group flat text-row text-sm tabular-nums" open={selection?.kind === "recurring" && ended.some((i) => i.id === selection.id)}>
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 pb-3 t-section [&::-webkit-details-marker]:hidden">
            Encerrados <span className="text-muted-foreground">{ended.length}</span>
            <span aria-hidden className="text-faint transition-transform group-open:rotate-90">›</span>
          </summary>
          <ul className="text-muted-foreground">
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
function InstallmentList({ plans, categories, selection }: { plans: InstallmentPlanWithCard[]; categories: { id: string; name: string; color: string }[]; selection: Selection }) {
  const categoryOf = new Map(categories.map((c) => [c.id, c]));
  return (
    <section aria-labelledby="parcelas-title" className="flat text-row text-sm tabular-nums">
      <SectionHead
        id="parcelas-title"
        grid={PLAN_ROW}
        title="Parcelas"
        count={plans.length}
        columns={[{ label: "Progresso" }, { label: "Termina" }, { label: "Parcela" }]}
      />
      {plans.length === 0 ? (
        <EmptyState className="px-3 pt-2.5">Nenhuma compra parcelada em andamento.</EmptyState>
      ) : (
        <ul>
          {plans.map((p) => {
            const selected = selection?.kind === "plan" && selection.key === p.key;
            const current = p.upcoming[0]!.number;
            const category = p.categoryId ? categoryOf.get(p.categoryId) : undefined;
            return (
              <li key={p.key}>
                <Link href={hrefFor(selected ? null : { kind: "plan", key: p.key })} scroll={false} aria-current={selected ? "true" : undefined} className={rowClass(PLAN_ROW, selected)}>
                  <NameCell name={p.description} category={category ?? null} />
                  <span className={`flex min-w-0 items-center gap-2 ${PHONE_SUB}`}>
                    <PhonePill category={category ?? null} />
                    <Progress current={current} total={p.total} />
                    <span className="text-caption whitespace-nowrap text-muted-foreground sm:hidden">até {shortMonth(p.upcoming.at(-1)!.date)}</span>
                  </span>
                  <span className="text-right text-caption text-muted-foreground max-sm:hidden">{shortMonth(p.upcoming.at(-1)!.date)}</span>
                  <span className={AMOUNT_CELL}>
                    <Money cents={p.amount} format="amount" />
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

/** The current installment over the total: a neutral bar (not a status) and "3/10". */
function Progress({ current, total }: { current: number; total: number }) {
  return (
    <span className="flex min-w-0 flex-1 items-center justify-end gap-2" aria-label={`parcela ${current} de ${total}`}>
      <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-bar-soft">
        <span className="block h-full rounded-full bg-bar-muted" style={{ width: `${(current / total) * 100}%` }} />
      </span>
      <span aria-hidden className="min-w-[2.6rem] text-right text-caption text-soft">
        {current}/{total}
      </span>
    </span>
  );
}

async function RecurringDetail({
  item,
  late,
  skipped,
  today,
  categories,
  accounts,
}: {
  item: RecurringListItem;
  late: ReturnType<typeof recurringOverview<RecurringListItem>>["late"];
  skipped: string[];
  today: IsoDate;
  categories: { id: string; name: string; color: string }[];
  accounts: { id: string; name: string }[];
}) {
  const candidates = await Promise.all(late.map((l) => listOccurrenceCandidates(l.expected)));
  return (
    <RecurringPanel
      item={item}
      late={late.map(({ period, expected, amount, charges }, i) => ({ period, expected, amount, charges, candidates: candidates[i]! }))}
      timeline={timeline(item, new Set(late.map((l) => l.period)), skipped, today)}
      years={yearTotals(item.occurrences)}
      currentYear={today.slice(0, 4)}
      categories={categories}
      accounts={accounts}
    />
  );
}

async function PlanDetail({ plan, categories, today }: { plan: InstallmentPlanWithCard; categories: { id: string; name: string; color: string }[]; today: IsoDate }) {
  const seen = await listPlanInstallments(plan);
  const category = categories.find((c) => c.id === plan.categoryId);
  const numbers = Array.from({ length: plan.total }, (_, i) => i + 1);
  const dateOf = (n: number) => plan.upcoming.find((u) => u.number === n)?.date ?? seen.find((s) => s.number === n)?.date ?? null;
  const total = seen.reduce((s, i) => s - i.amount, 0) + plan.remainingAmount;
  const current = plan.upcoming[0]!.number;
  return (
    <div className="text-sm">
      <PanelTop
        name={plan.description}
        dot={category?.color ?? null}
        label="Parcela"
        figure={<PanelFigure cents={plan.amount} />}
        note={`${current} de ${plan.total} · até ${shortMonth(plan.upcoming.at(-1)!.date)}`}
      />

      <PanelSection>
        <ol className="grid grid-cols-6 gap-1.5">
          {numbers.map((n) => {
            const date = dateOf(n);
            const state = n <= plan.lastNumber ? "seen" : n === plan.lastNumber + 1 ? "next" : "ahead";
            return (
              <li key={n} title={`parcela ${n}`} className="flex flex-col items-center gap-1.5">
                <span aria-hidden className={`h-7 w-full rounded-md ${state === "seen" ? "bg-bar-muted" : state === "next" ? "bg-primary" : "border border-input bg-sunken"}`} />
                <span className={`text-xs ${state === "next" ? "text-foreground" : "text-muted-foreground"}`}>
                  {date ? (date.startsWith(today.slice(0, 4)) ? monthName(date.slice(0, 7)).slice(0, 3) : shortMonth(date)) : n}
                </span>
              </li>
            );
          })}
        </ol>
        <PanelNote>
          Total <Money cents={total} />, faltam <Money cents={plan.remainingAmount} />. As parcelas que ainda não chegaram são previstas no valor da última.
        </PanelNote>
      </PanelSection>

      <PanelSection>
        <PanelProps>
          <PanelProp label="Categoria">
            <PropValue dot={category?.color ?? null} muted={!category}>
              {category?.name ?? "Sem categoria"}
            </PropValue>
          </PanelProp>
          <PanelProp label="Cartão">
            <AccountName name={plan.account.name} color={plan.account.color} />
          </PanelProp>
          <PanelProp label="Compra">
            <PropValue>{formatShortDate(plan.purchaseDate)}/{plan.purchaseDate.slice(0, 4)}</PropValue>
          </PanelProp>
        </PanelProps>
      </PanelSection>

      <PanelSection
        title="Já lançadas"
        count={seen.length}
        aside={
          <Link href={`/accounts?card=${plan.accountId}`} className="text-caption text-primary hover:underline">
            Ver faturas ›
          </Link>
        }
      >
        <PanelTxRows
          rows={seen.map((s) => ({ id: s.id, date: s.date, description: `parcela ${s.number} de ${plan.total}`, amount: s.amount, amountClassName: "" }))}
          empty="Nenhuma parcela importada ainda."
        />
      </PanelSection>
    </div>
  );
}
