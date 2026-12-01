import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { PageHeader } from "@/components/page-header";
import { listAccounts } from "@/features/accounts/queries";
import { getPlanMonth, getUpcoming, linkCandidates, type PlanMonth, type UpcomingPlan } from "@/features/budget/plan-queries";
import { DebtDialog } from "@/features/debts/components/debt-form";
import { DebtRow } from "@/features/debts/components/debt-row";
import { listDebts, type DebtListItem } from "@/features/debts/queries";
import { PlannedExpenseDialog, PlannedExpenseList, type PlannedOptions } from "@/features/planned/components/planned-expenses";
import { listProjectOptions } from "@/features/projects/queries";
import { RecurringCard } from "@/features/recurring/components/recurring-card";
import { listRecurringExpenses } from "@/features/recurring/queries";
import { summarizeRecurring } from "@/features/recurring/summary";
import { listCategoryOptions } from "@/features/transactions/queries";
import { currentYearMonth, formatShortDate, formatYearMonth, isValidYearMonth, shiftYearMonth, todayInSaoPaulo, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

/** What is already contracted and goes into each month's Fixos: recurring, installments, planned expenses and debts. */
export default function CommitmentsPage({ searchParams }: PageProps<"/planning/commitments">) {
  return (
    <div className="space-y-4">
      <PageHeader title="Compromissos" description="O que já está contratado. Tudo aqui entra nos Fixos do mês." />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <CommitmentsView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const monthName = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;

/** "mai/27". */
const shortLabel = (ym: YearMonth) => `${monthName(ym).slice(0, 3)}/${ym.slice(2, 4)}`;

/** Raises the first letter: "ainda sai…" → "Ainda sai…". */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function CommitmentsView({ searchParams }: Pick<PageProps<"/planning/commitments">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const today = todayInSaoPaulo();
  const [data, upcoming, recurring, debts, accounts, categories, projects] = await Promise.all([
    getPlanMonth(month),
    getUpcoming(),
    listRecurringExpenses(),
    listDebts(),
    listAccounts(),
    listCategoryOptions(),
    listProjectOptions(),
  ]);
  const candidates = await linkCandidates(upcoming.planned);
  const plannedOptions: PlannedOptions = { categories: categories.map(({ id, name }) => ({ id, name })), projects };
  const recurringOptions = {
    accounts: accounts.map(({ id, name }) => ({ id, name })),
    categories: categories.map(({ id, name }) => ({ id, name })),
  };

  return (
    <>
      <FixedStrip data={data} plans={upcoming.plans} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <RecurringSection items={recurring} today={today} options={recurringOptions} />
          <section id="previstos" aria-labelledby="previstos-title" className="card scroll-mt-6">
            <div className="flex items-baseline gap-2">
              <h2 id="previstos-title" className="flex-1 text-[15px] font-semibold">
                Gastos previstos
              </h2>
              <PlannedExpenseDialog
                month={shiftYearMonth(currentYearMonth(), 1)}
                options={plannedOptions}
                trigger={
                  <button type="button" className="text-sm text-primary hover:underline">
                    + Gasto previsto
                  </button>
                }
              />
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Gastos pontuais que você já sabe que vêm (IPVA, um presente). Saem daqui quando você vincula a compra.
            </p>
            <div className="mt-2 text-sm">
              <PlannedExpenseList items={upcoming.planned} candidates={Object.fromEntries(candidates)} options={plannedOptions} showMonth />
            </div>
          </section>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <InstallmentsSection plans={upcoming.plans} />
          <DebtsSection debts={debts} today={today} />
        </div>
      </div>
    </>
  );
}

/** The month's Fixos and what makes them up, as the Orçamento counts them. */
function FixedStrip({ data, plans }: { data: PlanMonth; plans: UpcomingPlan[] }) {
  const href = (ym: YearMonth) => `/planning/commitments?${new URLSearchParams({ m: ym })}`;
  const recurring = data.recurring.reduce((s, r) => s + Math.max(r.expected, r.actual), 0);
  const installments = data.installments.reduce((s, i) => s + i.amount, 0);
  const planned = data.planned.reduce((s, p) => s + p.amount, 0);
  const payable = data.debts.payable.reduce((s, d) => s + d.remaining, 0);
  const lastInstallment = plans.reduce<string | null>((max, p) => {
    const last = p.upcoming.at(-1)?.date ?? null;
    return last && (!max || last > max) ? last : max;
  }, null);
  const arrow = "btn-secondary inline-flex size-9 shrink-0 items-center justify-center p-0 sm:size-7";

  return (
    <section aria-label={`Fixos de ${monthName(data.month)}`} className="card">
      <dl className="grid grid-cols-2 gap-x-5 gap-y-4 tabular-nums lg:grid-cols-[auto_repeat(4,1fr)] lg:divide-x lg:divide-divider [&>div]:lg:px-5 [&>div:first-child]:lg:pl-0">
        <div className="col-span-2 lg:col-span-1">
          <dt className="flex items-center gap-2 text-[13px] text-soft">
            <Link href={href(shiftYearMonth(data.month, -1))} className={arrow} aria-label="Mês anterior">
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
            <Link href={href(shiftYearMonth(data.month, 1))} className={arrow} aria-label="Próximo mês">
              <ChevronRight className="size-4" aria-hidden />
            </Link>
            Fixos de {monthName(data.month)}
            {data.month.slice(0, 4) !== currentYearMonth().slice(0, 4) && ` de ${data.month.slice(0, 4)}`}
          </dt>
          <dd className="mt-1 text-[28px] leading-tight font-medium">{formatBRL(data.plan.fixed)}</dd>
          <dd className="text-xs text-muted-foreground">
            <Link href={`/planning?${new URLSearchParams({ m: data.month })}`} className="hover:text-primary">
              no Orçamento de {monthName(data.month)} ›
            </Link>
          </dd>
        </div>
        <Part swatch="bg-soft" label="Recorrentes" value={recurring} sub={count(data.recurring.length, "recorrente", "recorrentes")} />
        <Part
          swatch="bg-primary"
          label="Parcelas"
          value={installments}
          sub={`${count(data.installments.length, "compra", "compras")}${lastInstallment ? ` · acabam em ${shortLabel(lastInstallment.slice(0, 7))}` : ""}`}
        />
        <Part
          swatch="bg-warning-strong"
          label="A pagar"
          value={payable}
          sub={
            data.debts.payable.length === 0
              ? "nada vence no mês"
              : data.debts.payable.length === 1
                ? `${data.debts.payable[0]!.name}${data.debts.payable[0]!.dueDate ? ` · vence ${formatShortDate(data.debts.payable[0]!.dueDate)}` : ""}`
                : count(data.debts.payable.length, "pendência", "pendências")
          }
        />
        <Part swatch="bg-faint" label="Previstos" value={planned} sub={data.planned.length === 0 ? "nenhum gasto previsto" : count(data.planned.length, "gasto", "gastos")} />
      </dl>
    </section>
  );
}

function Part({ swatch, label, value, sub }: { swatch: string; label: string; value: number; sub: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[13px] text-soft">
        <span aria-hidden className={`size-2 rounded-full ${swatch}`} />
        {label}
      </dt>
      <dd className="mt-1 text-[22px] font-medium">{formatBRL(value)}</dd>
      <dd className="text-xs text-muted-foreground">{sub}</dd>
    </div>
  );
}

function SectionHead({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <h2 id={id} className="flex-1 text-[15px] font-semibold">
        {title}
      </h2>
      {children}
    </div>
  );
}

function RecurringSection({
  items,
  today,
  options,
}: {
  items: Awaited<ReturnType<typeof listRecurringExpenses>>;
  today: string;
  options: Omit<Parameters<typeof RecurringCard>[0], "item" | "status">;
}) {
  const overview = summarizeRecurring(items, today);
  const groups = [
    { title: "Entradas", list: overview.items.filter(({ item }) => item.direction === "in") },
    { title: "Mensais", list: overview.items.filter(({ item }) => item.direction === "out" && item.cadence === "monthly") },
    { title: "Anuais", list: overview.items.filter(({ item }) => item.direction === "out" && item.cadence === "yearly") },
  ].filter((g) => g.list.length > 0);
  const notes = [
    overview.stillDue > 0 && `ainda sai ${formatBRL(overview.stillDue)} este mês`,
    overview.lateCount > 0 && `${count(overview.lateCount, "não apareceu", "não apareceram")} no dia`,
    overview.yearlyCount > 0 && `anuais ${formatBRL(overview.yearlyTotal)} por ano`,
    overview.incomeMonthlyCount > 0 && `entradas ${formatBRL(overview.incomeMonthlyTotal)}/mês`,
  ].filter((note): note is string => typeof note === "string");

  return (
    <section id="recorrentes" aria-labelledby="recorrentes-title" className="card scroll-mt-6">
      <SectionHead id="recorrentes-title" title="Recorrentes">
        {items.length > 0 && <span className="font-medium tabular-nums">{formatBRL(overview.monthlyTotal)}/mês</span>}
      </SectionHead>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Contas que se repetem. Nascem em{" "}
        <Link href="/transactions" className="text-primary hover:underline">
          Transações
        </Link>
        , selecionando algumas ocorrências e clicando em <strong className="font-medium">Tornar recorrente</strong>.
        {notes.length > 0 && <> {sentence(notes.join(" · "))}.</>}
      </p>
      {groups.length === 0 ? (
        <p className="pt-2 text-sm text-muted-foreground">Nenhum recorrente ainda.</p>
      ) : (
        groups.map((group) => (
          <div key={group.title} className="mt-3">
            {groups.length > 1 && <h3 className="text-xs tracking-wide text-muted-foreground uppercase">{group.title}</h3>}
            <ul className="divide-y divide-divider">
              {group.list
                .sort((a, b) => Number(!!a.item.endedAt) - Number(!!b.item.endedAt))
                .map(({ item, status }) => (
                  <RecurringCard key={item.id} item={item} status={status} {...options} />
                ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

/** Purchases still being paid in installments, by card, ending soonest first. */
function InstallmentsSection({ plans }: { plans: UpcomingPlan[] }) {
  const monthly = plans.reduce((s, p) => s + p.amount, 0);
  const remaining = plans.reduce((s, p) => s + p.remainingAmount, 0);
  const cards = new Map<string, { id: string; name: string; color: string; plans: UpcomingPlan[] }>();
  for (const p of [...plans].sort((a, b) => a.upcoming.at(-1)!.date.localeCompare(b.upcoming.at(-1)!.date))) {
    const card = cards.get(p.accountId) ?? { id: p.accountId, ...p.account, plans: [] };
    card.plans.push(p);
    cards.set(p.accountId, card);
  }
  const last = plans.reduce<string | null>((max, p) => {
    const end = p.upcoming.at(-1)!.date;
    return !max || end > max ? end : max;
  }, null);

  return (
    <section id="parcelas" aria-labelledby="parcelas-title" className="card scroll-mt-6">
      <SectionHead id="parcelas-title" title="Parcelas">
        {plans.length > 0 && <span className="font-medium tabular-nums">{formatBRL(monthly)}/mês</span>}
      </SectionHead>
      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
        {plans.length === 0
          ? "Compras parceladas no cartão aparecem aqui sozinhas."
          : `Faltam ${formatBRL(remaining)}${last ? ` · a última termina em ${shortLabel(last.slice(0, 7))}` : ""}. As que faltam são previstas no valor da última.`}
      </p>
      {plans.length === 0 ? (
        <p className="pt-2 text-sm text-muted-foreground">Nenhuma compra parcelada em andamento.</p>
      ) : (
        [...cards.values()].map((card) => (
          <div key={card.id} className="mt-3">
            <h3 className="flex items-center gap-2 text-[13px] font-medium">
              <ColorDot color={card.color} className="size-2" />
              <span className="flex-1">{card.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {count(card.plans.length, "compra", "compras")} ·{" "}
                <Link href={`/transactions/bills?card=${card.id}`} className="text-primary hover:underline">
                  ver faturas ›
                </Link>
              </span>
            </h3>
            <ul className="divide-y divide-divider text-[13px]">
              {card.plans.map((p) => (
                <PlanItem key={p.key} plan={p} />
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

function PlanItem({ plan }: { plan: UpcomingPlan }) {
  const end = plan.upcoming.at(-1)!.date.slice(0, 7);
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 py-2">
      <span className="min-w-0">
        <span className="block truncate" title={plan.description}>
          {plan.description}
        </span>
        <span className="text-xs text-muted-foreground">
          {plan.lastNumber}/{plan.total} · termina {shortLabel(end)}
        </span>
      </span>
      <span className="text-right tabular-nums">
        {formatBRL(plan.amount)}
        <span className="text-xs text-muted-foreground">/mês</span>
        <span className="block text-xs text-muted-foreground">falta {formatBRL(plan.remainingAmount)}</span>
      </span>
      <div aria-hidden className="col-span-2 flex gap-0.5">
        {Array.from({ length: plan.total }, (_, i) => (
          <span
            key={i}
            className={`h-1 flex-1 rounded-sm ${i < plan.lastNumber ? "bg-[color-mix(in_oklch,var(--primary)_35%,var(--bar-soft))]" : i === plan.lastNumber ? "bg-primary" : "bg-bar-soft"}`}
          />
        ))}
      </div>
    </li>
  );
}

function DebtsSection({ debts, today }: { debts: DebtListItem[]; today: string }) {
  const open = debts.filter((d) => d.status === "open");
  const done = debts.filter((d) => d.status !== "open");
  return (
    <section id="dividas" aria-labelledby="dividas-title" className="card scroll-mt-6">
      <SectionHead id="dividas-title" title="A receber e a pagar">
        <DebtDialog
          today={today}
          trigger={
            <button type="button" className="text-sm text-primary hover:underline">
              + Nova pendência
            </button>
          }
        />
      </SectionHead>
      <p className="mt-0.5 text-xs text-muted-foreground">Quem te deve e o que você deve. Pagamentos que chegam vão para o Inbox.</p>
      <DebtGroup title="A pagar" debts={open.filter((d) => d.direction === "out")} today={today} />
      <DebtGroup title="A receber" debts={open.filter((d) => d.direction === "in")} today={today} />
      {done.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[13px] text-muted-foreground">Quitadas e encerradas ({done.length})</summary>
          <ul className="mt-1 divide-y divide-divider">
            {done.map((d) => (
              <DebtRow key={d.id} debt={d} today={today} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function DebtGroup({ title, debts, today }: { title: string; debts: DebtListItem[]; today: string }) {
  const total = debts.reduce((sum, d) => sum + d.remaining, 0);
  return (
    <div className="mt-3">
      <h3 className="flex justify-between text-[13px] font-medium text-soft">
        {title}
        {debts.length > 0 && <span className="tabular-nums">{formatBRL(total)}</span>}
      </h3>
      {debts.length === 0 ? (
        <p className="pt-1 text-sm text-muted-foreground">Nada em aberto.</p>
      ) : (
        <ul className="divide-y divide-divider">
          {debts.map((d) => (
            <DebtRow key={d.id} debt={d} today={today} />
          ))}
        </ul>
      )}
    </div>
  );
}
