import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getPlanMonth, getUpcoming, linkCandidates, type FundInMonth, type Upcoming, type UpcomingMonth, type UpcomingPlan } from "@/features/budget/plan-queries";
import { PAYCHECK_LABEL } from "@/features/income/income";
import { PlannedExpenseDialog, PlannedExpenseList, type PlannedOptions } from "@/features/planned/components/planned-expenses";
import { listProjectOptions } from "@/features/projects/queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import { currentYearMonth, formatShortDate, formatYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

const HORIZONS = [6, 12] as const;

export default function UpcomingPage({ searchParams }: PageProps<"/planning/upcoming">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <UpcomingView searchParams={searchParams} />
    </Suspense>
  );
}

const monthName = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;

/** "mai/27". */
const shortLabel = (ym: YearMonth) => `${monthName(ym).slice(0, 3)}/${ym.slice(2, 4)}`;

/** "1.234,56" without the currency. */
const plain = (cents: number) => formatBRL(cents).replace("R$", "").trim();

const sum = (values: Iterable<number>) => [...values].reduce((s, v) => s + v, 0);

type Fund = Pick<FundInMonth, "id" | "name" | "color" | "targetAmount" | "targetMonth" | "balance" | "monthly">;

async function UpcomingView({ searchParams }: Pick<PageProps<"/planning/upcoming">, "searchParams">) {
  await requireSession();
  const { h } = await searchParams;
  const horizon = h === "6" ? 6 : 12;
  const current = currentYearMonth();
  const [upcoming, now, categories, projects] = await Promise.all([getUpcoming(), getPlanMonth(current), listCategoryOptions(), listProjectOptions()]);
  const candidates = await linkCandidates(upcoming.planned);
  const options: PlannedOptions = { categories: categories.map(({ id, name }) => ({ id, name })), projects };
  const months = upcoming.months.slice(0, horizon);
  const funds: Fund[] = now.funds;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-prose flex-1 text-sm text-muted-foreground">
          O que vem pela frente com o que já está contratado: renda da folha, parcelas, recorrentes, previstos e dívidas. O que sobra depois do gasto alvo
          vai para os fundos, na ordem da fila.
        </p>
        <nav aria-label="Horizonte" className="inline-flex rounded-lg border border-border bg-card p-0.5 text-sm">
          {HORIZONS.map((n) => (
            <Link
              key={n}
              href={`/planning/upcoming?h=${n}`}
              aria-current={horizon === n ? "page" : undefined}
              className="rounded-md px-3 py-1 text-muted-foreground aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium aria-[current=page]:text-primary"
            >
              {n} meses
            </Link>
          ))}
        </nav>
      </div>

      <Summary months={months} upcoming={upcoming} funds={funds} target={now.target} />
      <CapacityChart months={months} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <MonthList months={months} upcoming={upcoming} funds={funds} />
        <FundsOnTheWay months={months} upcoming={upcoming} funds={funds} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
        <InstallmentsCard plans={upcoming.plans} months={months} />
        <section aria-labelledby="planned" className="card">
          <div className="flex items-baseline gap-2">
            <h2 id="planned" className="flex-1 text-[15px] font-semibold">
              Gastos previstos
            </h2>
            <PlannedExpenseDialog
              month={shiftYearMonth(current, 1)}
              options={options}
              trigger={
                <button type="button" className="text-sm text-primary hover:underline">
                  + Gasto previsto
                </button>
              }
            />
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">Gastos pontuais que você já sabe que vêm. Saem daqui quando você vincula a compra.</p>
          <div className="mt-2 text-sm">
            <PlannedExpenseList items={upcoming.planned} candidates={Object.fromEntries(candidates)} options={options} showMonth />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Recorrentes ({formatBRL(months[0]?.recurring ?? 0)}/mês) ficam em{" "}
            <Link href="/planning/recurring" className="text-primary hover:underline">
              Recorrentes
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}

/** The four numbers on top, and a smaller strip with the saving outlook. */
function Summary({ months, upcoming, funds, target }: { months: UpcomingMonth[]; upcoming: Upcoming; funds: Fund[]; target: { amount: number; average: number } }) {
  if (months.length === 0) return null;
  const last = months.at(-1)!;
  const { plan, real, levers } = upcoming.projection;
  const free = sum(months.map((m) => m.free));
  const tightest = months.reduce((a, b) => (b.capacity < a.capacity ? b : a));
  const firstFree = months.findIndex((m, i) => m.installments.count === 0 && months.slice(i).every((n) => n.installments.count === 0));
  const atEnd = (p: typeof plan) => sum(funds.map((f) => p.months[months.length]?.balances.get(f.id) ?? f.balance));
  const today = sum(funds.map((f) => f.balance));
  const capacity = sum(months.map((m) => Math.max(0, m.capacity)));
  const realCapacity = sum(months.map((m) => Math.max(0, m.realCapacity)));
  const deadlines = funds.filter((f) => f.targetMonth !== null && f.monthly.status !== "reached").slice(0, 2);

  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Livre médio" value={<>{formatBRL(Math.round(free / months.length))}<span className="text-xs font-normal text-muted-foreground">/mês</span></>}>
          nos próximos {months.length} meses · o alvo e a folga · {formatBRL(free)} no total
        </Kpi>
        <Kpi label="Mês mais apertado" value={<span className="capitalize">{monthName(tightest.month)}</span>}>
          {tightest.capacity < 0 ? `nem o gasto alvo cabe: faltam ${plain(-tightest.capacity)}` : `cabe guardar só ${plain(tightest.capacity)}`}
          {tightest.carry !== null && tightest.carry < 0 && ` · começa devendo ${plain(-tightest.carry)}`}
        </Kpi>
        <Kpi label="Parcelas acabam em" value={firstFree < 0 ? `depois de ${shortLabel(last.month)}` : firstFree === 0 ? "nenhuma" : shortLabel(months[firstFree]!.month)}>
          {months[0]!.installments.amount > 0
            ? `libera ${plain(months[0]!.installments.amount)}/mês aos poucos, conforme cada compra termina`
            : "nenhuma compra parcelada em andamento"}
        </Kpi>
        <Kpi label={`Nos fundos em ${shortLabel(last.month)}`} value={formatBRL(atEnd(plan))}>
          hoje {formatBRL(today)} · no ritmo real {formatBRL(atEnd(real))} · sem rendimento
        </Kpi>
      </dl>
      <dl className="grid overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-2 lg:grid-cols-4">
        <Mini label={`Cabe guardar em ${months.length} meses`} value={plain(capacity)}>
          no ritmo real {plain(realCapacity)}
        </Mini>
        <Mini label="Gasto alvo × média real" value={`${plain(target.amount)} × ${plain(target.average)}`}>
          {target.average > 0 && target.amount < target.average
            ? `mirando ${Math.round((1 - target.amount / target.average) * 100)}% abaixo`
            : "baixar o alvo libera mais para os fundos"}
        </Mini>
        {deadlines.map((f) => {
          const arrival = plan.arrival.get(f.id) ?? null;
          const lever = levers.get(f.id);
          const late = arrival === null || arrival > f.targetMonth!;
          return (
            <Mini key={f.id} label={f.name} value={arrival ? shortLabel(arrival) : "não chega"} tone={late ? (lever === null ? "negative" : "warning") : "positive"}>
              prazo {shortLabel(f.targetMonth!)}
              {late && lever ? ` · ${plain(lever)}/mês a menos chega` : late ? " · mude o prazo ou o alvo" : " · no prazo"}
            </Mini>
          );
        })}
      </dl>
    </div>
  );
}

function Kpi({ label, value, children }: { label: string; value: ReactNode; children: ReactNode }) {
  return (
    <div className="card">
      <dt className="text-[13px] text-soft">{label}</dt>
      <dd className="mt-1 text-[22px] font-medium tabular-nums">{value}</dd>
      <dd className="text-xs text-muted-foreground">{children}</dd>
    </div>
  );
}

const TONES = { positive: "text-positive", warning: "text-warning", negative: "text-negative", none: "" } as const;

function Mini({ label, value, tone = "none", children }: { label: string; value: string; tone?: keyof typeof TONES; children: ReactNode }) {
  return (
    <div className="border-divider px-3.5 py-2.5 text-xs text-muted-foreground not-first:border-t sm:not-first:border-t-0 sm:[&:nth-child(n+2)]:border-l">
      <dt>{label}</dt>
      <dd className={`mt-0.5 text-[15px] font-medium tabular-nums ${TONES[tone] || "text-foreground"}`}>{value}</dd>
      <dd className="text-[11px]">{children}</dd>
    </div>
  );
}

/** Cabe guardar month by month: with the target, and at the real pace. */
function CapacityChart({ months }: { months: UpcomingMonth[] }) {
  const max = Math.max(1, ...months.map((m) => Math.max(m.capacity, m.realCapacity)));
  const height = (v: number) => `${Math.max(0, v) / max * 100}%`;
  return (
    <section aria-labelledby="capacity" className="card">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="capacity" className="flex-1 text-[15px] font-semibold">
          Cabe guardar mês a mês
        </h2>
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full bg-primary" /> com o alvo
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full bg-bar-soft" /> no ritmo real
          </span>
        </span>
      </div>
      <div aria-hidden className="mt-6 grid h-36 items-end gap-2" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
        {months.map((m) => (
          <div key={m.month} className="relative flex h-full items-end justify-center gap-0.5">
            <span className={`absolute -top-5 text-[10.5px] tabular-nums ${m.capacity < 0 ? "text-negative" : "text-soft"}`}>
              {Math.round(m.capacity / 100).toLocaleString("pt-BR")}
            </span>
            <span className="w-[42%] rounded-t bg-primary" style={{ height: height(m.capacity) }} />
            <span className="w-[42%] rounded-t bg-bar-soft" style={{ height: height(m.realCapacity) }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 grid gap-2 border-t border-border pt-1.5 text-center text-xs text-muted-foreground" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
        {months.map((m) => (
          <span key={m.month}>{monthName(m.month).slice(0, 3)}</span>
        ))}
      </div>
      <ul className="sr-only">
        {months.map((m) => (
          <li key={m.month}>
            {formatYearMonth(m.month)}: cabe guardar {formatBRL(m.capacity)}, no ritmo real {formatBRL(m.realCapacity)}
          </li>
        ))}
      </ul>
    </section>
  );
}

type Chip = { text: string; tone: "pri" | "info" | "warn" | "pos" | "neg" | "none"; title?: string };

const CHIP_TONES: Record<Chip["tone"], string> = {
  pri: "bg-brand-soft text-primary",
  info: "bg-info-soft text-info",
  warn: "bg-warning-soft text-warning",
  pos: "bg-positive-soft text-positive",
  neg: "bg-negative-soft text-negative",
  none: "bg-muted text-muted-foreground",
};

/** What happens in a month that changes the sum: paychecks beyond the salary, installments ending, debts, planned expenses, funds arriving. */
function monthEvents(m: UpcomingMonth, upcoming: Upcoming, funds: Fund[]): Chip[] {
  const next = monthName(shiftYearMonth(m.month, 1)).slice(0, 3);
  const ending = m.installments.ending;
  return [
    ...m.paychecks.filter((p) => p.kind !== "salary").map((p): Chip => ({ text: `${PAYCHECK_LABEL[p.kind]} +${plain(p.amount)}`, tone: "info" })),
    ...(m.paychecks.some((p) => p.kind === "salary" && p.vacationId) ? [{ text: "salário com dias de férias", tone: "info" } as Chip] : []),
    ...(ending.length > 0
      ? [
          {
            text: `última parcela: ${ending.length === 1 ? ending[0]!.description : `${ending.length} compras`} · +${plain(sum(ending.map((e) => e.amount)))} em ${next}`,
            title: ending.map((e) => e.description).join(", "),
            tone: "none",
          } as Chip,
        ]
      : []),
    ...m.debts.payable.map((d): Chip => ({ text: `a pagar: ${d.name} ${plain(d.remaining)}${d.dueDate ? ` dia ${Number(d.dueDate.slice(8, 10))}` : ""}`, tone: "warn" })),
    ...m.debts.receivable.map((d): Chip => ({ text: `a receber: ${d.name} ${plain(d.remaining)}`, tone: "info" })),
    ...m.planned.map((p): Chip => ({ text: `previsto: ${p.name} ${plain(p.amount)}`, tone: "warn" })),
    ...funds.filter((f) => upcoming.projection.plan.arrival.get(f.id) === m.month).map((f): Chip => ({ text: `🎯 ${f.name} completa`, tone: "pos" })),
  ];
}

/** Consecutive months with the same sums and nothing happening in them read as one row ("ago – out"). */
function groupMonths(months: UpcomingMonth[], events: Map<YearMonth, Chip[]>): UpcomingMonth[][] {
  const key = (m: UpcomingMonth) => JSON.stringify([m.income, m.fixed, m.target, m.capacity, m.realCapacity, m.carry, [...m.allocation]]);
  const groups: UpcomingMonth[][] = [];
  for (const m of months) {
    const last = groups.at(-1);
    const quiet = (events.get(m.month) ?? []).length === 0;
    if (last && quiet && (events.get(last[0]!.month) ?? []).length === 0 && key(last[0]!) === key(m)) last.push(m);
    else groups.push([m]);
  }
  return groups;
}

function MonthList({ months, upcoming, funds }: { months: UpcomingMonth[]; upcoming: Upcoming; funds: Fund[] }) {
  const events = new Map(months.map((m) => [m.month, monthEvents(m, upcoming, funds)]));
  const groups = groupMonths(months, events);
  return (
    <section aria-label="Mês a mês" className="card pt-3">
      <div className="grid grid-cols-[6rem_repeat(3,minmax(0,1fr))_minmax(0,1.15fr)_0.75rem] gap-2.5 border-b border-border pt-1 pb-1.5 text-right text-[11px] text-muted-foreground">
        <span className="text-left">Mês</span>
        <span>Renda</span>
        <span>Fixos</span>
        <span>Gasto alvo</span>
        <span>Cabe guardar</span>
        <span />
      </div>
      {groups.map((group, i) => (
        <MonthRow key={group[0]!.month} group={group} chips={events.get(group[0]!.month) ?? []} funds={funds} open={i === 0} />
      ))}
    </section>
  );
}

function MonthRow({ group, chips, funds, open }: { group: UpcomingMonth[]; chips: Chip[]; funds: Fund[]; open: boolean }) {
  const m = group[0]!;
  const last = group.at(-1)!;
  const name = group.length > 1 ? `${monthName(m.month).slice(0, 3)} – ${monthName(last.month).slice(0, 3)}` : monthName(m.month);
  const income = (m.carry ?? 0) + m.income;
  const allocated = funds.filter((f) => (m.allocation.get(f.id) ?? 0) > 0);
  const slack = Math.max(0, m.capacity) - m.save;
  const allChips: Chip[] = [
    ...allocated.map((f): Chip => ({ text: `${f.name} ${plain(m.allocation.get(f.id)!)}`, tone: "pri" })),
    ...(slack > 0 ? [{ text: `folga ${plain(slack)}`, tone: "pos" } as Chip] : []),
    ...chips,
    ...(m.realCapacity !== m.capacity
      ? [{ text: m.realCapacity < 0 ? `no ritmo real: falta ${plain(-m.realCapacity)}` : `no ritmo real: ${plain(m.realCapacity)}`, tone: m.realCapacity < 0 ? "neg" : "none" } as Chip]
      : []),
  ];

  return (
    <details open={open} className="group border-t border-divider first-of-type:border-t-0">
      <summary className="grid cursor-pointer list-none grid-cols-[6rem_repeat(3,minmax(0,1fr))_minmax(0,1.15fr)_0.75rem] items-center gap-2.5 pt-2.5 pb-1 text-right text-[13px] tabular-nums hover:bg-sunken [&::-webkit-details-marker]:hidden">
        <span className="text-left text-sm font-medium capitalize">
          {name}
          {m.month.endsWith("-01") && group.length === 1 && <span className="ml-1 text-xs font-normal text-muted-foreground">{m.month.slice(2, 4)}</span>}
        </span>
        <span>
          {plain(income)}
          {m.carry !== null && m.carry !== 0 && <span className="block text-[11px] text-muted-foreground">com {plain(m.carry)} de antes</span>}
        </span>
        <span>−{plain(m.fixed)}</span>
        <span>−{plain(m.target)}</span>
        <span className={`text-base font-semibold ${m.capacity < 0 ? "text-negative" : ""}`}>{plain(m.capacity)}</span>
        <span aria-hidden className="text-faint transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      {allChips.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pb-2.5">
          {allChips.map((c, i) => (
            <span key={i} title={c.title} className={`max-w-full truncate rounded-full px-2 text-[11px] ${CHIP_TONES[c.tone]}`}>
              {c.text}
            </span>
          ))}
        </div>
      )}
      <MonthDetail m={m} funds={funds} />
    </details>
  );
}

/** The month's sum in three blocks: what comes in, what is fixed, where the rest goes. */
function MonthDetail({ m, funds }: { m: UpcomingMonth; funds: Fund[] }) {
  const income: [string, number][] = [
    ...m.paychecks.map((p): [string, number] => [`${PAYCHECK_LABEL[p.kind]}${p.kind === "salary" && p.vacationId ? " (com férias)" : ""}`, p.amount]),
    ...m.debts.receivable.map((d): [string, number] => [`A receber · ${d.name}`, d.remaining]),
    ...(m.carry !== null && m.carry !== 0 ? [[`Vindo de ${monthName(shiftYearMonth(m.month, -1))}`, m.carry] as [string, number]] : []),
  ];
  const fixed: [string, number][] = [
    ...(m.installments.count > 0 ? [[`Parcelas · ${m.installments.count} ${m.installments.count === 1 ? "compra" : "compras"}`, m.installments.amount] as [string, number]] : []),
    ...(m.recurring > 0 ? [["Recorrentes", m.recurring] as [string, number]] : []),
    ...m.planned.map((p): [string, number] => [`Previsto · ${p.name}`, p.amount]),
    ...m.debts.payable.map((d): [string, number] => [`A pagar · ${d.name}${d.dueDate ? ` (${formatShortDate(d.dueDate)})` : ""}`, d.remaining]),
  ];
  const save: [string, number][] = funds.filter((f) => (m.allocation.get(f.id) ?? 0) > 0).map((f) => [f.name, m.allocation.get(f.id)!]);
  const slack = Math.max(0, m.capacity) - m.save;
  if (slack > 0) save.push(["Folga (fica no Livre)", slack]);
  const total = (m.carry ?? 0) + m.income;

  return (
    <div className="pb-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Block title="Renda" swatch="bg-positive-strong" total={total} items={income} />
        <Block title="Fixos" swatch="bg-soft" total={-m.fixed} items={fixed.map(([n, v]) => [n, -v])} />
        <Block title="Guardar" swatch="bg-primary" total={-m.save} items={save.map(([n, v]) => [n, -v])} empty="Nada cabe nos fundos." />
      </div>
      <p className="mt-2 flex flex-wrap items-baseline justify-end gap-x-2.5 text-[13px] text-soft tabular-nums">
        <span>
          {plain(total)} − {plain(m.fixed)} − alvo {plain(m.target)} =
        </span>
        <b className={`text-[15px] text-foreground ${m.capacity < 0 ? "text-negative" : ""}`}>cabe guardar {plain(m.capacity)}</b>
        <Link href={`/planning?m=${m.month}`} className="text-xs text-primary hover:underline">
          Orçamento de {monthName(m.month)} →
        </Link>
      </p>
    </div>
  );
}

function Block({ title, swatch, total, items, empty }: { title: string; swatch: string; total: number; items: [string, number][]; empty?: string }) {
  return (
    <div className="rounded-lg border border-divider bg-sunken px-3.5 py-3 text-[13px] tabular-nums">
      <h4 className="mb-1.5 flex items-center gap-1.5 border-b border-border pb-1.5 text-xs font-medium text-soft">
        <span aria-hidden className={`size-2 rounded-full ${swatch}`} />
        {title}
        <b className="ml-auto text-[13px] font-semibold text-foreground">{plain(total)}</b>
      </h4>
      {items.length === 0 ? (
        <p className="py-1 text-xs text-muted-foreground">{empty ?? "—"}</p>
      ) : (
        items.map(([name, value]) => (
          <div key={name} className="flex items-baseline gap-2 py-1">
            <span className="min-w-0 truncate text-soft" title={name}>
              {name}
            </span>
            <span aria-hidden className="min-w-2 flex-1 -translate-y-0.5 border-b border-dotted border-input" />
            <span>{plain(value)}</span>
          </div>
        ))
      )}
    </div>
  );
}

/** Each fund at the end of the horizon, in line, with when it arrives and what gets it there on time. */
function FundsOnTheWay({ months, upcoming, funds }: { months: UpcomingMonth[]; upcoming: Upcoming; funds: Fund[] }) {
  const { plan, real, levers } = upcoming.projection;
  const end = months.at(-1)?.month;
  return (
    <section aria-labelledby="funds" className="card">
      <div className="flex items-baseline gap-2">
        <h2 id="funds" className="flex-1 text-[15px] font-semibold">
          Fundos no caminho
        </h2>
        {end && <span className="text-xs text-muted-foreground">hoje → {shortLabel(end)}</span>}
      </div>
      {funds.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nenhum fundo.</p>
      ) : (
        <ul className="mt-1 divide-y divide-divider">
          {funds.map((f, i) => {
            const projected = plan.months[months.length]?.balances.get(f.id) ?? f.balance;
            const arrival = plan.arrival.get(f.id) ?? null;
            const realArrival = real.arrival.get(f.id) ?? null;
            const lever = levers.get(f.id);
            const target = f.targetAmount;
            const scale = Math.max(target ?? 0, projected, 1);
            const late = target !== null && f.targetMonth !== null && (arrival === null || arrival > f.targetMonth);
            return (
              <li key={f.id} className="py-3">
                <div className="flex items-center gap-2 font-medium">
                  <span className="grid size-5 place-items-center rounded-full bg-brand-soft text-[11px] text-primary">{i + 1}</span>
                  <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: f.color }} />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                </div>
                <div aria-hidden className="relative mt-2 h-2 overflow-hidden rounded-full bg-bar-soft">
                  <span className="absolute inset-y-0 left-0 rounded-full opacity-35" style={{ width: `${(projected / scale) * 100}%`, backgroundColor: f.color }} />
                  <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(f.balance / scale) * 100}%`, backgroundColor: f.color }} />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                  {plain(f.balance)} → {plain(projected)}
                  {target !== null && ` de ${plain(target)}`}
                  {target === null
                    ? " · sem alvo"
                    : f.monthly.status === "reached"
                      ? " · alvo atingido"
                      : arrival
                        ? (
                          <>
                            {" · "}
                            <span className={late ? "text-warning" : "text-positive"}>chega {shortLabel(arrival)}</span>
                            {f.targetMonth && ` (prazo ${shortLabel(f.targetMonth)})`}
                            {realArrival !== arrival && ` · ritmo real ${realArrival ? shortLabel(realArrival) : "não chega"}`}
                          </>
                        )
                        : (
                          <span className="text-negative"> · não chega em 5 anos</span>
                        )}
                </p>
                {late && (
                  <p className="mt-1 text-xs text-warning">
                    {lever ? `${plain(lever)}/mês a menos no gasto alvo chega no prazo` : "nenhum corte realista chega no prazo: mude o prazo ou o alvo"}
                  </p>
                )}
                {target !== null && f.targetMonth === null && f.monthly.amount === 0 && f.monthly.status !== "reached" && (
                  <p className="mt-1 text-xs text-muted-foreground">parado: pede 0/mês</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Projeção só com o que cabe guardar; rendimento fica de fora.</p>
    </section>
  );
}

function InstallmentsCard({ plans, months }: { plans: UpcomingPlan[]; months: UpcomingMonth[] }) {
  const remaining = plans.reduce((s, p) => s + p.remainingAmount, 0);
  const cards = new Map<string, { name: string; color: string; plans: UpcomingPlan[] }>();
  for (const p of plans) {
    const card = cards.get(p.accountId) ?? { ...p.account, plans: [] };
    card.plans.push(p);
    cards.set(p.accountId, card);
  }

  return (
    <section aria-labelledby="installments" className="card">
      <h2 id="installments" className="flex items-baseline gap-2 text-[15px] font-semibold">
        <span className="flex-1">Parcelas que vêm</span>
        <span className="font-medium tabular-nums">{formatBRL(remaining)}</span>
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">O que falta pagar das compras parceladas, no mês de cada parcela.</p>
      <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
        {months.map((m) => (
          <div key={m.month} className="rounded-lg bg-muted px-2 py-1.5 text-xs text-muted-foreground">
            {monthName(m.month).slice(0, 3)}
            <span className="block text-[13px] font-medium text-foreground tabular-nums">{formatBRL(m.installments.amount).replace("R$", "").trim()}</span>
          </div>
        ))}
      </div>
      {plans.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhuma compra parcelada em andamento.</p>
      ) : (
        [...cards.values()].map((card) => (
          <div key={card.name} className="mt-4">
            <h3 className="flex items-center gap-2 text-[13px] font-medium">
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: card.color }} />
              <span className="flex-1">{card.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {card.plans.length} {card.plans.length === 1 ? "compra" : "compras"}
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
      <span className="min-w-0 truncate" title={plan.description}>
        {plan.description}{" "}
        <span className="text-xs text-muted-foreground">
          {plan.lastNumber}/{plan.total} · termina {shortLabel(end)}
        </span>
      </span>
      <span className="text-right tabular-nums">
        {formatBRL(plan.amount)}
        <span className="text-xs text-muted-foreground">/mês · falta {formatBRL(plan.remainingAmount)}</span>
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
