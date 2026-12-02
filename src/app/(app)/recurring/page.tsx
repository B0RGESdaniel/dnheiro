import { X } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { listAccounts } from "@/features/accounts/queries";
import { listInstallmentPlansWithCard, listPlanInstallments, type InstallmentPlanWithCard } from "@/features/installments/queries";
import { RecurringPanel } from "@/features/recurring/components/recurring-panel";
import { recurringOverview, timeline, yearTotals, type MonthStatus } from "@/features/recurring/overview";
import { listOccurrenceCandidates, listRecurringExpenses, listRecurringSkips, type RecurringListItem } from "@/features/recurring/queries";
import { previewRecurringMatch } from "@/features/recurring/service";
import { listCategoryOptions } from "@/features/transactions/queries";
import { formatShortDate, formatYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { formatAmount, formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function RecurringPage({ searchParams }: PageProps<"/recurring">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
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

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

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
  // What the active monthly items add up to, late ones included.
  const perMonth = items.filter((i) => i.cadence === "monthly" && !overview.ended.includes(i)).reduce((sum, i) => sum + i.expectedAmount, 0);
  const statusOf = new Map<string, MonthStatus>(overview.thisMonth.map((e) => [e.item.id, e.status]));

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold">Recorrentes</h1>
        <p className="text-base text-soft">{formatYearMonth(today.slice(0, 7))}</p>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <Summary overview={overview} plans={plans} month={today.slice(0, 7)} />
          <RecurringList overview={overview} perMonth={perMonth} selection={selection} />
          <InstallmentList plans={byEnd} categories={categories} selection={selection} />
        </div>
        <aside
          aria-label="Detalhes"
          className={`card max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[85vh] max-lg:overflow-y-auto max-lg:rounded-b-none max-lg:shadow-lg lg:sticky lg:top-4 ${selection ? "" : "max-lg:hidden"}`}
        >
          {selection ? (
            <>
              <Link href={hrefFor()} className="float-right -mt-1 -mr-1 rounded-md p-1 text-muted-foreground hover:bg-sunken" aria-label="Fechar">
                <X className="size-4" aria-hidden />
              </Link>
              <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
                {selection.kind === "recurring" ? (
                  <RecurringDetail
                    item={items.find((i) => i.id === selection.id)!}
                    late={overview.late.filter((l) => l.item.id === selection.id)}
                    status={statusOf.get(selection.id) ?? null}
                    skipped={skipped.get(selection.id) ?? []}
                    today={today}
                    accounts={accounts.map(({ id, name }) => ({ id, name }))}
                    categories={categories}
                  />
                ) : (
                  <PlanDetail plan={plans.find((plan) => plan.key === selection.key)!} categories={categories} today={today} />
                )}
              </Suspense>
            </>
          ) : (
            <div className="grid min-h-80 place-items-center text-center">
              <div>
                <p className="font-medium">Selecione para ver detalhes</p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Clique num recorrente para ver e editar os critérios, a linha do tempo e as transações; numa parcela para ver a compra.
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** "R$ 387,78" with the cents smaller. */
function Big({ cents, suffix }: { cents: number; suffix?: string }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  return (
    <p className="mt-2 mb-1 text-[34px] leading-tight font-medium tracking-tight tabular-nums">
      {text.slice(0, comma)}
      <span className="text-xl font-normal text-muted-foreground">{text.slice(comma)}</span>
      {suffix && <span className="ml-1.5 text-xl font-normal text-muted-foreground">{suffix}</span>}
    </p>
  );
}

/** This month's recurring items paid against what they add up to, and the month's installments beside them. */
function Summary({ overview, plans, month }: { overview: ReturnType<typeof recurringOverview<RecurringListItem>>; plans: InstallmentPlanWithCard[]; month: YearMonth }) {
  const pending = overview.thisMonth.filter((e) => e.status.kind !== "paid" && e.status.kind !== "skipped").length;
  const monthly = plans.reduce((s, p) => s + p.amount, 0);
  const remaining = plans.reduce((s, p) => s + p.remainingAmount, 0);
  const last = plans.reduce<IsoDate | null>((max, p) => {
    const end = p.upcoming.at(-1)!.date;
    return !max || end > max ? end : max;
  }, null);
  return (
    <section aria-label="Resumo do mês" className="card grid gap-5 tabular-nums md:grid-cols-[1.4fr_1fr]">
      <div>
        <h2 className="text-[13px] font-medium text-soft">Recorrentes em {monthName(month)}</h2>
        <Big cents={overview.paid} suffix="pago" />
        <div aria-hidden className="mt-2.5 mb-1.5 h-1.5 overflow-hidden rounded-full bg-bar-soft">
          <span className="block h-full rounded-full bg-positive" style={{ width: `${overview.expected > 0 ? Math.min(100, (overview.paid / overview.expected) * 100) : 0}%` }} />
        </div>
        <p className="text-[13px] text-muted-foreground">
          de <span className="text-foreground">{formatBRL(overview.expected)}</span>
          {pending > 0 && ` · faltam ${formatBRL(overview.remaining)} em ${count(pending, "recorrente", "recorrentes")}`}
          {" · "}
          {overview.late.length > 0 ? (
            <span className="text-negative">
              {count(overview.late.length, "atrasado", "atrasados")} ({formatBRL(overview.lateAmount)})
            </span>
          ) : (
            "nenhum atrasado"
          )}
        </p>
      </div>
      <div className="md:border-l md:border-border md:pl-5 max-md:border-t max-md:border-border max-md:pt-4">
        <h2 className="text-[13px] font-medium text-soft">Parcelas em {monthName(month)}</h2>
        <Big cents={monthly} />
        <p className="mt-2.5 text-[13px] text-muted-foreground">
          {plans.length === 0 ? (
            "Nenhuma compra parcelada em andamento."
          ) : (
            <>
              {count(plans.length, "compra", "compras")} · faltam {formatBRL(remaining)}
              {last && (
                <>
                  <br />a última termina em {shortMonth(last)}
                </>
              )}
            </>
          )}
        </p>
      </div>
    </section>
  );
}

function ListHead({ title, note, tone }: { title: string; note?: ReactNode; tone?: "negative" }) {
  return (
    <h3 className={`mt-4 mb-1 flex gap-2 text-xs font-medium tracking-wide uppercase ${tone === "negative" ? "text-negative" : "text-muted-foreground"}`}>
      {title}
      {note !== undefined && <span className="ml-auto tracking-normal normal-case tabular-nums">{note}</span>}
    </h3>
  );
}

function StatusBadge({ status }: { status: MonthStatus | { kind: "late"; expected: IsoDate } }) {
  const base = "rounded px-1.5 py-0.5 text-xs whitespace-nowrap";
  switch (status.kind) {
    case "paid":
      return <span className={`${base} bg-positive-soft text-positive`}>✓ pago {formatShortDate(status.date)}</span>;
    case "upcoming":
      return <span className={`${base} bg-muted text-soft`}>dia {formatShortDate(status.expected)}</span>;
    case "due":
      return <span className={`${base} bg-warning-soft text-warning`}>esperado {status.expected === todayInSaoPaulo() ? "hoje" : formatShortDate(status.expected)}</span>;
    case "late":
      return <span className={`${base} bg-negative-soft text-negative`}>não apareceu · {formatShortDate(status.expected)}</span>;
    case "skipped":
      return <span className={`${base} bg-muted text-muted-foreground`}>não teve</span>;
  }
}

/** The round mark on the left of a row: ✓ paid, ! late, ring when expected now. */
function Mark({ kind }: { kind: MonthStatus["kind"] | "late" | "future" | "ended" }) {
  const style =
    kind === "paid"
      ? "border-positive bg-positive text-white"
      : kind === "late"
        ? "border-negative text-negative font-bold"
        : kind === "due"
          ? "border-warning"
          : "border-border";
  return (
    <span aria-hidden className={`grid size-[18px] shrink-0 place-items-center rounded-full border-[1.5px] text-[11px] ${style}`}>
      {kind === "paid" ? "✓" : kind === "late" ? "!" : ""}
    </span>
  );
}

function RecurringRow({
  item,
  selection,
  mark,
  badge,
  sub,
}: {
  item: RecurringListItem;
  selection: Selection;
  mark: ReactNode;
  badge?: ReactNode;
  sub?: string;
}) {
  const selected = selection?.kind === "recurring" && selection.id === item.id;
  const details = [
    sub ?? (item.cadence === "monthly" ? `dia ${item.day}` : `todo ano em ${formatShortDate(`2000-${String(item.month ?? 1).padStart(2, "0")}-${String(item.day).padStart(2, "0")}`)}`),
    item.charges.length > 1 && `${item.charges.length} cobranças`,
    item.categoryName,
    item.accountName,
  ].filter(Boolean);
  return (
    <li>
      <Link
        href={hrefFor(selected ? null : { kind: "recurring", id: item.id })}
        scroll={false}
        aria-current={selected ? "true" : undefined}
        className={`-mx-2 grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg px-2 py-2 sm:grid-cols-[18px_minmax(0,1fr)_auto_6rem] ${selected ? "bg-brand-soft" : "hover:bg-sunken"}`}
      >
        {mark}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 font-medium">
            <ColorDot color={item.categoryColor} className="size-2" />
            <span className="truncate">{item.name}</span>
          </span>
          <span className="block truncate text-xs text-muted-foreground">{details.join(" · ")}</span>
          {badge && <span className="mt-1 block sm:hidden">{badge}</span>}
        </span>
        <span className="max-sm:hidden">{badge}</span>
        <span className="text-right tabular-nums">{formatAmount(-item.expectedAmount)}</span>
      </Link>
    </li>
  );
}

function RecurringList({
  overview,
  perMonth,
  selection,
}: {
  overview: ReturnType<typeof recurringOverview<RecurringListItem>>;
  perMonth: number;
  selection: Selection;
}) {
  const { late, thisMonth, future, ended } = overview;
  const paidCount = thisMonth.filter((e) => e.status.kind === "paid").length;
  const empty = late.length + thisMonth.length + future.length + ended.length === 0;
  return (
    <section aria-labelledby="recorrentes-title" className="card">
      <h2 id="recorrentes-title" className="flex items-baseline gap-2 text-[15px] font-semibold">
        Recorrentes
        {perMonth > 0 && <span className="ml-auto text-[13px] font-normal text-muted-foreground tabular-nums">{formatBRL(perMonth)}/mês</span>}
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Nascem em{" "}
        <Link href="/transactions" className="text-primary hover:underline">
          Transações
        </Link>
        : selecione algumas ocorrências e clique em <strong className="font-medium">Tornar recorrente</strong>.
      </p>

      {empty ? (
        <p className="pt-3 text-sm text-muted-foreground">Nenhum recorrente ainda.</p>
      ) : (
        <>
          <ListHead title="Atrasados" note={late.length > 0 ? late.length : undefined} tone={late.length > 0 ? "negative" : undefined} />
          {late.length === 0 ? (
            <p className="py-1 text-[13px] text-muted-foreground">Nada atrasado.</p>
          ) : (
            <ul>
              {late.map((l) => (
                <RecurringRow
                  key={`${l.item.id}:${l.period}`}
                  item={l.item}
                  selection={selection}
                  mark={<Mark kind="late" />}
                  badge={<StatusBadge status={{ kind: "late", expected: l.expected }} />}
                />
              ))}
            </ul>
          )}

          <ListHead title="Este mês" note={thisMonth.length > 0 ? `${paidCount} de ${thisMonth.length} pagos` : undefined} />
          {thisMonth.length === 0 ? (
            <p className="py-1 text-[13px] text-muted-foreground">Nada previsto para este mês.</p>
          ) : (
            <ul>
              {thisMonth.map(({ item, status }) => (
                <RecurringRow key={item.id} item={item} selection={selection} mark={<Mark kind={status.kind} />} badge={<StatusBadge status={status} />} />
              ))}
            </ul>
          )}

          <ListHead title="Futuros" />
          {future.length === 0 ? (
            <p className="py-1 text-[13px] text-muted-foreground">Nenhum. Aqui entram os anuais que não vencem este mês, por data.</p>
          ) : (
            <ul>
              {future.map(({ item, next }) => (
                <RecurringRow key={item.id} item={item} selection={selection} mark={<Mark kind="future" />} badge={<span className="text-xs text-muted-foreground">{shortMonth(next)}</span>} />
              ))}
            </ul>
          )}

          {ended.length > 0 && (
            <details className="group mt-4" open={selection?.kind === "recurring" && ended.some((i) => i.id === selection.id)}>
              <summary className="flex cursor-pointer list-none gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                <span className="transition-transform group-open:rotate-90">▸</span> Encerrados
                <span className="ml-auto tracking-normal normal-case tabular-nums">{ended.length}</span>
              </summary>
              <ul className="mt-1 text-muted-foreground">
                {ended.map((item) => (
                  <RecurringRow key={item.id} item={item} selection={selection} mark={<Mark kind="ended" />} sub={`encerrado em ${formatShortDate(item.endedAt!)}`} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

/** Purchases still being paid in installments, ending soonest first: the only list of installments. */
function InstallmentList({
  plans,
  categories,
  selection,
}: {
  plans: InstallmentPlanWithCard[];
  categories: { id: string; color: string }[];
  selection: Selection;
}) {
  const colorOf = new Map(categories.map((c) => [c.id, c.color]));
  const monthly = plans.reduce((s, p) => s + p.amount, 0);
  return (
    <section aria-labelledby="parcelas-title" className="card">
      <h2 id="parcelas-title" className="flex items-baseline gap-2 text-[15px] font-semibold">
        Parcelas
        {plans.length > 0 && <span className="ml-auto text-[13px] font-normal text-muted-foreground tabular-nums">{formatBRL(monthly)}/mês</span>}
      </h2>
      <p className="mt-0.5 mb-2 text-xs text-muted-foreground">
        Compras parceladas no cartão aparecem aqui sozinhas. Cada parcela conta no mês da compra + (n − 1), na categoria da compra.
      </p>
      {plans.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma compra parcelada em andamento.</p>
      ) : (
        <ul>
          {plans.map((p) => {
            const selected = selection?.kind === "plan" && selection.key === p.key;
            const next = p.upcoming[0]!;
            return (
              <li key={p.key}>
                <Link
                  href={hrefFor(selected ? null : { kind: "plan", key: p.key })}
                  scroll={false}
                  aria-current={selected ? "true" : undefined}
                  className={`-mx-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 rounded-lg px-2 py-2 text-[13px] ${selected ? "bg-brand-soft" : "hover:bg-sunken"}`}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-medium">
                      <ColorDot color={p.categoryId ? colorOf.get(p.categoryId) : null} className="size-2" />
                      <span className="truncate" title={p.description}>
                        {p.description}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      próxima {next.number}/{p.total} em {shortMonth(next.date)} · termina {shortMonth(p.upcoming.at(-1)!.date)} · {p.account.name}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    {formatAmount(p.amount)}
                    <span className="text-xs text-muted-foreground">/mês</span>
                    <span className="block text-xs text-muted-foreground">falta {formatAmount(p.remainingAmount)}</span>
                  </span>
                  <Segments plan={p} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** One segment per installment: seen, the next one, still ahead. */
function Segments({ plan }: { plan: InstallmentPlanWithCard }) {
  return (
    <span aria-hidden className="col-span-2 flex gap-0.5">
      {Array.from({ length: plan.total }, (_, i) => (
        <span
          key={i}
          className={`h-1 flex-1 rounded-sm ${i < plan.lastNumber ? "bg-[color-mix(in_oklch,var(--primary)_35%,var(--bar-soft))]" : i === plan.lastNumber ? "bg-primary" : "bg-bar-soft"}`}
        />
      ))}
    </span>
  );
}

async function RecurringDetail({
  item,
  late,
  status,
  skipped,
  today,
  accounts,
  categories,
}: {
  item: RecurringListItem;
  late: ReturnType<typeof recurringOverview<RecurringListItem>>["late"];
  status: MonthStatus | null;
  skipped: string[];
  today: IsoDate;
  accounts: { id: string; name: string }[];
  categories: { id: string; name: string; color: string }[];
}) {
  const candidates = await Promise.all(late.map((l) => listOccurrenceCandidates(l.expected)));
  return (
    <RecurringPanel
      item={item}
      status={late.length > 0 ? <StatusBadge status={{ kind: "late", expected: late.at(-1)!.expected }} /> : status && <StatusBadge status={status} />}
      late={late.map(({ period, expected, amount, charges }, i) => ({ period, expected, amount, charges, candidates: candidates[i]! }))}
      timeline={timeline(item, new Set(late.map((l) => l.period)), skipped, today)}
      years={yearTotals(item.occurrences)}
      accounts={accounts}
      categories={categories}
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
  return (
    <div className="text-sm">
      <h2 className="flex items-center gap-2 pr-8 text-lg font-semibold">
        <ColorDot color={category?.color ?? null} />
        <span className="truncate" title={plan.description}>
          {plan.description}
        </span>
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Compra em {formatShortDate(plan.purchaseDate)}/{plan.purchaseDate.slice(0, 4)} · {plan.account.name}
        {category && ` · ${category.name}`}
      </p>
      <p className="mt-3 text-2xl font-medium tracking-tight tabular-nums">
        {formatBRL(plan.amount)}
        <span className="ml-1 text-sm font-normal text-muted-foreground">/mês · {plan.total}×</span>
      </p>
      <p className="text-xs text-muted-foreground tabular-nums">
        total {formatBRL(total)} · falta {formatBRL(plan.remainingAmount)} · termina {shortMonth(plan.upcoming.at(-1)!.date)}
      </p>

      <section className="mt-4 border-t border-divider pt-4">
        <h3 className="mb-2 text-[13px] font-medium text-soft">Parcelas</h3>
        <ol className="flex overflow-x-auto pb-1">
          {numbers.map((n, i) => {
            const date = dateOf(n);
            const state = n <= plan.lastNumber ? "seen" : n === plan.lastNumber + 1 ? "next" : "ahead";
            return (
              <li key={n} className={`relative grid min-w-10 justify-items-center gap-0.5 text-[11px] ${state === "next" ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                {i > 0 && <span aria-hidden className="absolute top-1.5 right-1/2 left-[-50%] h-px bg-border" />}
                <span
                  aria-hidden
                  className={`relative z-[1] size-3 rounded-full border ${state === "seen" ? "border-positive bg-positive" : state === "next" ? "border-2 border-warning bg-card" : "border-border bg-card"}`}
                />
                {n}
                {date && <span className="text-[10px]">{date.startsWith(today.slice(0, 4)) ? monthName(date.slice(0, 7)).slice(0, 3) : shortMonth(date)}</span>}
              </li>
            );
          })}
        </ol>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Parcela n conta no mês da compra + (n − 1). As que ainda não chegaram são previstas no valor da última.
        </p>
      </section>

      <section className="mt-4 border-t border-divider pt-4">
        <h3 className="mb-2 flex items-baseline justify-between text-[13px] font-medium text-soft">
          Já lançadas
          <Link href={`/transactions/bills?card=${plan.accountId}`} className="text-xs font-normal text-primary hover:underline">
            ver faturas ›
          </Link>
        </h3>
        {seen.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma parcela importada ainda.</p>
        ) : (
          <ul className="divide-y divide-divider">
            {seen.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-1.5 text-[13px]">
                <span className="w-11 shrink-0 text-muted-foreground tabular-nums">{formatShortDate(s.date)}</span>
                <span className="min-w-0 flex-1 truncate">
                  parcela {s.number}/{plan.total}
                </span>
                <span className="tabular-nums">{formatBRL(s.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
