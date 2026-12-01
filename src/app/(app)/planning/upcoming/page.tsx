import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { getPlanMonth, getUpcoming, type FundInMonth, type UpcomingMonth } from "@/features/budget/plan-queries";
import { PAYCHECK_LABEL } from "@/features/income/income";
import { currentYearMonth, formatShortDate, formatYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

const HORIZONS = [6, 12] as const;

export default function UpcomingPage({ searchParams }: PageProps<"/planning/upcoming">) {
  return (
    <div className="space-y-4">
      <PageHeader title="Próximos meses" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <UpcomingView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const monthName = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;

/** "mai/27". */
const shortLabel = (ym: YearMonth) => `${monthName(ym).slice(0, 3)}/${ym.slice(2, 4)}`;

/** "1.234,56" without the currency. */
const plain = (cents: number) => formatBRL(cents).replace(/R\$\s*/, "");

const sum = (values: Iterable<number>) => [...values].reduce((s, v) => s + v, 0);

type Fund = Pick<FundInMonth, "id" | "name" | "color" | "targetAmount" | "targetMonth" | "balance" | "monthly" | "arrival">;

async function UpcomingView({ searchParams }: Pick<PageProps<"/planning/upcoming">, "searchParams">) {
  await requireSession();
  const { h } = await searchParams;
  const horizon = h === "6" ? 6 : 12;
  const current = currentYearMonth();
  const [upcoming, now] = await Promise.all([getUpcoming(), getPlanMonth(current)]);
  const months = upcoming.months.slice(0, horizon);
  const funds: Fund[] = now.funds;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-prose flex-1 text-sm text-muted-foreground">
          O que vem pela frente com o que já está contratado: renda da folha, parcelas, recorrentes, previstos e dívidas. Depois do gasto alvo, o que sobra
          cabe guardar; as metas com prazo pedem o que falta até lá, e o que não for aplicado passa para o mês seguinte.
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

      <Summary months={months} funds={funds} target={now.target} />
      <CapacityChart months={months} />

      <MonthList months={months} funds={funds} />

      <p className="text-sm text-muted-foreground">
        Recorrentes, parcelas, gastos previstos e dívidas, um por um, estão em{" "}
        <Link href="/planning/commitments" className="text-primary hover:underline">
          Compromissos
        </Link>
        .
      </p>
    </div>
  );
}

/** The four numbers on top, and a smaller strip with the saving outlook. */
function Summary({ months, funds, target }: { months: UpcomingMonth[]; funds: Fund[]; target: { amount: number; average: number } }) {
  if (months.length === 0) return null;
  const last = months.at(-1)!;
  const tightest = months.reduce((a, b) => (b.capacity < a.capacity ? b : a));
  const firstFree = months.findIndex((m, i) => m.installments.count === 0 && months.slice(i).every((n) => n.installments.count === 0));
  const capacity = sum(months.map((m) => Math.max(0, m.capacity)));
  const realCapacity = sum(months.map((m) => Math.max(0, m.realCapacity)));
  const asked = Math.round(sum(months.map((m) => m.save)) / months.length);
  const fits = Math.round(capacity / months.length);
  const deadlines = funds.filter((f) => f.targetMonth !== null && f.monthly.status !== "reached").slice(0, 2);

  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Cabe guardar por mês" value={formatBRL(fits)}>
          em média nos próximos {months.length} meses · {formatBRL(capacity)} no total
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
        <Kpi label="Metas pedem por mês" value={formatBRL(asked)}>
          {asked === 0 ? "nenhuma meta com prazo" : `em média · ${fits >= asked ? "cabe guardar o que todas pedem" : `faltam ${plain(asked - fits)}/mês para todas`}`}
        </Kpi>
      </dl>
      <dl className="grid overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-2 lg:grid-cols-4">
        <Mini label="No ritmo real" value={`${plain(Math.round(realCapacity / months.length))}/mês`}>
          o que cabe guardar se o gasto seguir a média · {plain(realCapacity)} em {months.length} meses
        </Mini>
        <Mini label="Gasto alvo × média real" value={`${plain(target.amount)} × ${plain(target.average)}`}>
          {target.average > 0 && target.amount < target.average
            ? `mirando ${Math.round((1 - target.amount / target.average) * 100)}% abaixo`
            : "baixar o alvo libera mais para guardar"}
        </Mini>
        {deadlines.map((f) => {
          const late = f.arrival === null || f.arrival > f.targetMonth!;
          return (
            <Mini key={f.id} label={f.name} value={f.arrival ? shortLabel(f.arrival) : "sem aportes"} tone={late ? "warning" : "positive"}>
              prazo {shortLabel(f.targetMonth!)} · no seu ritmo de aportes{late ? `; pede ${plain(f.monthly.amount)}/mês` : ""}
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
  // On a phone the labels would collide: only the current month, the lowest and the highest.
  const byCapacity = months.map((m, i) => [m.capacity, i] as const).sort((a, b) => a[0] - b[0]);
  const labeled = new Set([0, byCapacity[0]?.[1] ?? 0, byCapacity.at(-1)?.[1] ?? 0]);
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
        {months.map((m, i) => (
          <div key={m.month} className="relative flex h-full items-end justify-center gap-0.5">
            <span
              className={`absolute -top-5 text-[10.5px] tabular-nums ${m.capacity < 0 ? "text-negative" : "text-soft"} ${labeled.has(i) ? "" : "max-sm:hidden"}`}
            >
              {Math.round(m.capacity / 100).toLocaleString("pt-BR")}
            </span>
            <span className="w-[42%] rounded-t bg-primary" style={{ height: height(m.capacity) }} />
            <span className="w-[42%] rounded-t bg-bar-soft" style={{ height: height(m.realCapacity) }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 grid gap-2 border-t border-border pt-1.5 text-center text-xs text-muted-foreground" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
        {months.map((m, i) => (
          <span key={m.month} className={labeled.has(i) ? "" : "max-sm:invisible"}>
            {monthName(m.month).slice(0, 3)}
          </span>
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

/** What happens in a month that changes the sum: paychecks beyond the salary, installments ending, debts, planned expenses, goals arriving. */
function monthEvents(m: UpcomingMonth, funds: Fund[]): Chip[] {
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
    ...funds.filter((f) => f.arrival === m.month).map((f): Chip => ({ text: `🎯 ${f.name} completa no seu ritmo`, tone: "pos" })),
  ];
}

/** Consecutive months with the same sums and nothing happening in them read as one row ("ago – out"). */
function groupMonths(months: UpcomingMonth[], events: Map<YearMonth, Chip[]>): UpcomingMonth[][] {
  const key = (m: UpcomingMonth) => JSON.stringify([m.income, m.fixed, m.target, m.capacity, m.realCapacity, m.carry, [...m.asks]]);
  const groups: UpcomingMonth[][] = [];
  for (const m of months) {
    const last = groups.at(-1);
    const quiet = (events.get(m.month) ?? []).length === 0;
    if (last && quiet && (events.get(last[0]!.month) ?? []).length === 0 && key(last[0]!) === key(m)) last.push(m);
    else groups.push([m]);
  }
  return groups;
}

function MonthList({ months, funds }: { months: UpcomingMonth[]; funds: Fund[] }) {
  const events = new Map(months.map((m) => [m.month, monthEvents(m, funds)]));
  const groups = groupMonths(months, events);
  return (
    <section aria-label="Mês a mês" className="card pt-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_0.75rem] sm:grid-cols-[6rem_repeat(3,minmax(0,1fr))_minmax(0,1.15fr)_0.75rem] gap-2.5 border-b border-border pt-1 pb-1.5 text-right text-[11px] text-muted-foreground">
        <span className="text-left">Mês</span>
        {/* On a phone only the month and what fits; the rest is in the open month. */}
        <span className="max-sm:hidden">Renda</span>
        <span className="max-sm:hidden">Fixos</span>
        <span className="max-sm:hidden">Gasto alvo</span>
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
  const asking = funds.filter((f) => m.asks.has(f.id));
  const slack = Math.max(0, m.capacity) - m.save;
  const allChips: Chip[] = [
    ...asking.map((f): Chip => ({ text: `${f.name} ${plain(m.asks.get(f.id)!)}`, tone: "pri" })),
    ...(slack > 0 ? [{ text: `sobra ${plain(slack)}`, tone: "pos" } as Chip] : []),
    ...chips,
    ...(m.realCapacity !== m.capacity
      ? [{ text: m.realCapacity < 0 ? `no ritmo real: falta ${plain(-m.realCapacity)}` : `no ritmo real: ${plain(m.realCapacity)}`, tone: m.realCapacity < 0 ? "neg" : "none" } as Chip]
      : []),
  ];

  return (
    <details open={open} className="group border-t border-divider first-of-type:border-t-0">
      <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_0.75rem] sm:grid-cols-[6rem_repeat(3,minmax(0,1fr))_minmax(0,1.15fr)_0.75rem] items-center gap-2.5 pt-2.5 pb-1 text-right text-[13px] tabular-nums hover:bg-sunken [&::-webkit-details-marker]:hidden">
        <span className="text-left text-sm font-medium capitalize">
          {name}
          {m.month.endsWith("-01") && group.length === 1 && <span className="ml-1 text-xs font-normal text-muted-foreground">{m.month.slice(2, 4)}</span>}
        </span>
        <span className="max-sm:hidden">
          {plain(income)}
          {m.carry !== null && m.carry !== 0 && <span className="block text-[11px] text-muted-foreground">com {plain(m.carry)} de antes</span>}
        </span>
        <span className="max-sm:hidden">−{plain(m.fixed)}</span>
        <span className="max-sm:hidden">−{plain(m.target)}</span>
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
  const save: [string, number][] = funds.filter((f) => m.asks.has(f.id)).map((f) => [f.name, m.asks.get(f.id)!]);
  const slack = Math.max(0, m.capacity) - m.save;
  if (slack > 0) save.push(["Sobra (passa para o mês seguinte)", slack]);
  const total = (m.carry ?? 0) + m.income;

  return (
    <div className="pb-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Block title="Renda" swatch="bg-positive-strong" total={total} items={income} />
        <Block title="Fixos" swatch="bg-soft" total={-m.fixed} items={fixed.map(([n, v]) => [n, -v])} />
        <Block title="Guardar" swatch="bg-primary" total={-m.save} items={save.map(([n, v]) => [n, -v])} empty="Nenhuma meta pede neste mês." />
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

