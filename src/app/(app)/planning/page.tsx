import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MonthNav } from "@/components/page-header";
import { CapEditor, MonthBadge, NewCapEditor, TargetEditor, TargetMonthBadge } from "@/features/budget/components/budget-editor";
import { Op, PlanStrip } from "@/features/budget/components/plan-editor";
import { getPlanMonth, getUpcoming, linkCandidates, type Carry, type FundInMonth, type FundOutlook, type PlanCap, type PlanMonth } from "@/features/budget/plan-queries";
import { FundDialog } from "@/features/funds/components/fund-dialog";
import { FundOrder } from "@/features/funds/components/fund-order";
import { PAYCHECK_LABEL } from "@/features/income/income";
import { PlannedExpenseDialog, PlannedExpenseList, type PlannedOptions } from "@/features/planned/components/planned-expenses";
import { listProjectOptions } from "@/features/projects/queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import {
  addDays,
  currentYearMonth,
  formatDateTime,
  formatShortDate,
  formatYearMonth,
  isValidYearMonth,
  monthRange,
  shiftYearMonth,
  type YearMonth,
} from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function BudgetPage({ searchParams }: PageProps<"/planning">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <BudgetView searchParams={searchParams} />
    </Suspense>
  );
}

const href = (month: YearMonth) => `/planning?${new URLSearchParams({ m: month })}`;

const shortMonth = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;


const FREE_SWATCH = "bg-[color-mix(in_oklch,var(--primary)_30%,var(--bar-soft))]";

async function BudgetView({ searchParams }: Pick<PageProps<"/planning">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const data = await getPlanMonth(month);
  const past = month < currentYearMonth();
  const [categories, projects, candidates, outlook] = await Promise.all([
    listCategoryOptions(),
    listProjectOptions(),
    linkCandidates(data.planned),
    past ? Promise.resolve(null) : getUpcoming().then((u) => u.projection),
  ]);
  const options: PlannedOptions = { categories: categories.map(({ id, name }) => ({ id, name })), projects };
  const { plan } = data;
  const label = formatYearMonth(month);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <MonthNav prev={href(shiftYearMonth(month, -1))} next={href(shiftYearMonth(month, 1))} className="capitalize sm:min-w-52">
          {label}
        </MonthNav>
      </header>

      <PlanStrip
        carry={data.carry ? { tile: <CarryTile carry={data.carry} month={month} />, panel: <CarryPanel data={data} carry={data.carry} /> } : undefined}
        income={{ tile: <IncomeTile data={data} />, panel: <IncomePanel data={data} /> }}
        fixed={{
          panel: <FixedPanel data={data} options={options} candidates={Object.fromEntries(candidates)} />,
          tile: (
          <Tile
            swatch="bg-soft"
            label="Fixos"
            value={plan.fixed}
            sub={[
              count(data.recurring.length, "recorrente"),
              count(data.installments.length, "parcela"),
              ...(data.planned.length > 0 ? [count(data.planned.length, "previsto")] : []),
              ...(data.debts.payable.length > 0 ? [`${data.debts.payable.length} a pagar`] : []),
            ].join(" · ")}
          />
          ),
        }}
        rest={
          past ? (
            <>
              <Op>−</Op>
              <a href="#guardar" className="rounded-lg px-2.5 py-2 hover:bg-muted">
                <Tile swatch="bg-primary" label="Guardou" value={plan.save} sub="o que entrou nos fundos" />
              </a>
              <Op>=</Op>
              <a href="#alvo" className="rounded-lg px-2.5 py-2 hover:bg-muted">
                <Tile
                  swatch={FREE_SWATCH}
                  label="Livre"
                  value={plan.free}
                  sub={
                    <>
                      gasto {formatBRL(plan.spent)} ·{" "}
                      <span className={plan.left < 0 ? "text-negative" : ""}>{leftText(plan.left, past)}</span>
                    </>
                  }
                />
              </a>
            </>
          ) : (
            <>
              <Op>−</Op>
              <a href="#alvo" className="rounded-lg px-2.5 py-2 hover:bg-muted">
                <Tile swatch={FREE_SWATCH} label="Gasto alvo" value={data.target.amount} sub={targetSub(data)} />
              </a>
              <Op>=</Op>
              <a
                href="#guardar"
                className="rounded-lg border border-[color-mix(in_oklch,var(--primary)_35%,var(--border))] bg-brand-soft px-2.5 py-2 hover:border-primary"
              >
                <Tile swatch="bg-primary" label="Cabe guardar" value={data.capacity} sub={capacitySub(data)} />
              </a>
            </>
          )
        }
        bar={<SplitBar data={data} past={past} />}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SpendingCard data={data} past={past} />
        <FundsCard data={data} past={past} outlook={outlook} />
      </div>
    </div>
  );
}

/** "restam R$ X", or "passou R$ X" past what the month had ("sobrou" / "faltou" once it's over). */
const leftText = (left: number, past: boolean) =>
  left < 0 ? `${past ? "faltou" : "passou"} ${formatBRL(-left)}` : `${past ? "sobrou" : "restam"} ${formatBRL(left)}`;

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Under the target tile: where it comes from. */
function targetSub(data: PlanMonth): string {
  const { target } = data;
  if (!target.value) return "a média real; defina o seu";
  if (target.average <= 0) return target.value.source === "month" ? `só em ${monthShort(data.month)}` : "por mês";
  const diff = Math.round((1 - target.amount / target.average) * 100);
  return `média real ${plain(target.average)}${diff > 0 ? ` · −${diff}%` : diff < 0 ? ` · +${-diff}%` : ""}`;
}

/** Under the capacity tile: what the funds ask, and what is left past them. */
function capacitySub(data: PlanMonth): string {
  if (data.capacity < 0) return "nem o gasto alvo cabe";
  if (data.slack > 0) return `fundos levam ${plain(data.capacity - data.slack)} · folga ${plain(data.slack)}`;
  return `os fundos pedem ${plain(data.asked)}`;
}

function Tile({ swatch, label, value, sub }: { swatch: string; label: ReactNode; value: number; sub: ReactNode }) {
  return (
    <>
      <span className="flex items-center gap-1.5 text-[13px] text-soft">
        <span aria-hidden className={`size-2 rounded-full ${swatch}`} />
        {label}
      </span>
      <span className={`mt-1 block text-[22px] font-medium tabular-nums ${value < 0 ? "text-negative" : ""}`}>{formatBRL(value)}</span>
      <span className="block text-xs text-muted-foreground">{sub}</span>
    </>
  );
}


const monthShort = (ym: YearMonth) => shortMonth(ym).slice(0, 3);

function CarryTile({ carry, month }: { carry: Carry; month: YearMonth }) {
  return (
    <Tile
      swatch={carry.amount < 0 ? "bg-negative-strong" : "bg-soft"}
      label={`Vindo de ${monthShort(shiftYearMonth(month, -1))}`}
      value={carry.amount}
      sub={carry.source === "actual" ? "contas − cartões na virada" : `o que ${monthShort(shiftYearMonth(month, -1))} tem hoje`}
    />
  );
}

function CarryPanel({ data, carry }: { data: PlanMonth; carry: Carry }) {
  const previous = shortMonth(shiftYearMonth(data.month, -1));
  return (
    <div className="text-sm">
      {carry.source === "actual" ? (
        <ul className="divide-y divide-divider">
          <li className="flex items-baseline gap-3 py-2">
            <span className="min-w-0 flex-1">
              Contas correntes
              <span className="block text-xs text-muted-foreground">saldo na última sincronização ({formatDateTime(carry.syncedAt)})</span>
            </span>
            <span className="tabular-nums">{formatBRL(carry.cash)}</span>
          </li>
          <li className="flex items-baseline gap-3 py-2">
            <span className="min-w-0 flex-1">
              Cartões
              <span className="block text-xs text-muted-foreground">faturas abertas e fechadas não pagas: compras que já contaram como gasto</span>
            </span>
            <span className="tabular-nums">{formatBRL(-carry.cardDebt)}</span>
          </li>
          <li className="flex items-baseline gap-3 py-2">
            <span className="min-w-0 flex-1">
              Movimentos desde {formatShortDate(monthRange(data.month).start)} desfeitos
              <span className="block text-xs text-muted-foreground">o que entrou e saiu no mês, para chegar à virada</span>
            </span>
            <span className="tabular-nums">{formatBRL(-carry.movedSince)}</span>
          </li>
        </ul>
      ) : (
        <p className="py-2 text-muted-foreground">
          O que {previous} tem livre hoje. Muda conforme você gasta e, na virada do mês, dá lugar ao saldo real das contas.
        </p>
      )}
      <div className="mt-1 flex justify-between border-t border-border pt-2 font-medium">
        <span>Vindo de {previous}</span>
        <span className={`tabular-nums ${carry.amount < 0 ? "text-negative" : ""}`}>{formatBRL(carry.amount)}</span>
      </div>
      {carry.amount < 0 ? (
        <p className="mt-3 rounded-lg border border-divider bg-sunken px-3 py-2 text-[13px]">
          {previous[0]!.toUpperCase() + previous.slice(1)} terminou devendo: a renda deste mês cobre esse valor antes de sobrar para o dia a dia.
        </p>
      ) : (
        carry.amount > 0 && (
          <p className="mt-3 rounded-lg border border-divider bg-sunken px-3 py-2 text-[13px]">
            Já está no Livre. Se guardar parte num fundo, o que entrar nele conta no Guardar do mês.
          </p>
        )
      )}
    </div>
  );
}

function IncomeTile({ data }: { data: PlanMonth }) {
  const { income } = data;
  const fromSalary = income.paychecks.reduce((sum, p) => sum + (p.deposit?.amount ?? 0), 0) + income.unexpected.reduce((sum, d) => sum + d.amount, 0);
  const extras = income.extras.reduce((sum, e) => sum + e.amount, 0);
  return (
    <Tile
      swatch="bg-positive-strong"
      label="Renda"
      value={data.plan.income}
      sub={
        !income.configured
          ? `recebido ${formatBRL(data.received)}`
          : income.pending > 0
            ? `falta cair ${formatBRL(income.pending)}`
            : `salário ${formatBRL(fromSalary)} · extras ${formatBRL(extras)}`
      }
    />
  );
}

function IncomePanel({ data }: { data: PlanMonth }) {
  const { income } = data;
  const past = data.month < currentYearMonth();
  return (
    <div className="text-sm">
      {!income.configured ? (
        <p className="py-2 text-muted-foreground">
          Sem salário informado, a renda é só o que entrou. Informe o salário em <Link href="/settings/salary" className="text-primary hover:underline">Ajustes › Salário e férias</Link>.
        </p>
      ) : (
        <>
          <h3 className="mt-3 mb-0.5 flex justify-between text-[13px] font-medium text-soft">
            <span>Folha</span>
            <span className="text-xs font-normal text-muted-foreground">previsto · caiu</span>
          </h3>
          <ul className="divide-y divide-divider">
            {income.paychecks.map((p) => (
              <li key={`${p.kind}:${p.date}`} className="flex items-baseline gap-3 py-2">
                <span className="min-w-0 flex-1">
                  {PAYCHECK_LABEL[p.kind]}
                  {p.kind === "salary" && p.vacationId && <span className="text-muted-foreground"> com dias de férias</span>}
                  <span className="block text-xs text-muted-foreground">
                    {p.deposit ? `caiu ${formatShortDate(p.deposit.date)} · vale o que caiu` : past ? "não caiu" : `previsto para ${formatShortDate(p.date)}`}
                  </span>
                </span>
                <span className="w-28 text-right text-muted-foreground tabular-nums">{formatBRL(p.amount)}</span>
                <span className="w-28 text-right tabular-nums">{p.deposit ? formatBRL(p.deposit.amount) : "—"}</span>
              </li>
            ))}
            {income.unexpected.map((d) => (
              <li key={`extra:${d.date}:${d.amount}`} className="flex items-baseline gap-3 py-2">
                <span className="min-w-0 flex-1">
                  Outro depósito do salário <span className="block text-xs text-muted-foreground">caiu {formatShortDate(d.date)}</span>
                </span>
                <span className="w-28 text-right text-muted-foreground">—</span>
                <span className="w-28 text-right tabular-nums">{formatBRL(d.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {income.extras.length > 0 && (
        <>
          <h3 className="mt-3 mb-0.5 text-[13px] font-medium text-soft">
            Outras entradas <span className="font-normal text-faint">· somam quando caem</span>
          </h3>
          <ul className="divide-y divide-divider">
            {income.extras.map((e) => (
              <li key={e.categoryId ?? "none"} className="flex items-center gap-3 py-2">
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  {e.color && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: e.color }} />}
                  <span className="truncate">{e.name}</span>
                </span>
                <span className="w-28 text-right tabular-nums">{formatBRL(e.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {data.debts.receivable.length > 0 && (
        <>
          <h3 className="mt-3 mb-0.5 text-[13px] font-medium text-soft">
            A receber <span className="font-normal text-faint">· o que falta, com vencimento no mês</span>
          </h3>
          <DebtList debts={data.debts.receivable} />
        </>
      )}
      <div className="mt-1 flex justify-between border-t border-border pt-2 font-medium">
        <span>Renda do mês</span>
        <span className="tabular-nums">{formatBRL(data.plan.income)}</span>
      </div>
      {income.configured && (
        <Link href="/settings/salary" className="mt-3 inline-block text-primary hover:underline">
          Salário, férias e 13º →
        </Link>
      )}
    </div>
  );
}

/** How the month's money splits, in the strip's order: the target before what is left to set aside, once the month is over what was set aside before what was free. */
function SplitBar({ data, past }: { data: PlanMonth; past: boolean }) {
  const { plan } = data;
  const save = { value: plan.save, className: "bg-primary" };
  const free = { value: Math.max(0, plan.free), className: FREE_SWATCH };
  const parts = [
    { value: -plan.carry, className: "bg-negative-strong opacity-60" },
    { value: plan.fixed, className: "bg-soft" },
    ...(past ? [save, free] : [free, save]),
  ].filter((p) => p.value > 0);
  if (parts.length === 0) return null;
  return (
    <div aria-hidden className="mt-3.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
      {parts.map((p, i) => (
        <span key={i} className={p.className} style={{ flexGrow: p.value }} />
      ))}
    </div>
  );
}

function FixedPanel({
  data,
  options,
  candidates,
}: {
  data: PlanMonth;
  options: PlannedOptions;
  candidates: Parameters<typeof PlannedExpenseList>[0]["candidates"];
}) {
  const recurringTotal = data.recurring.reduce((s, r) => s + Math.max(r.expected, r.actual), 0);
  const installmentsTotal = data.installments.reduce((s, i) => s + i.amount, 0);
  return (
    <div className="space-y-4 text-sm">
      <p className="pt-2 text-xs text-muted-foreground">
        Reservados desde o dia 1, pagos ou não. Item cobrado acima do previsto conta pelo valor cobrado.
      </p>
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        <div>
          <SubHead label="Recorrentes" total={recurringTotal} />
          {data.recurring.length === 0 ? (
            <Empty>Nenhum recorrente no mês.</Empty>
          ) : (
            <ul className="divide-y divide-divider">
              {data.recurring.map((r) => (
                <li key={r.id} className="flex items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate">
                    {r.name} {r.date && <span className="text-xs text-muted-foreground">{formatShortDate(r.date)}</span>}
                  </span>
                  <Pill paid={r.actual > 0} />
                  <span className="tabular-nums">{formatBRL(Math.max(r.expected, r.actual))}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <SubHead label="Parcelas" total={installmentsTotal} />
          {data.installments.length === 0 ? (
            <Empty>Nenhuma parcela no mês.</Empty>
          ) : (
            <ul className="divide-y divide-divider">
              {data.installments.map((i) => (
                <li key={i.key} className="flex items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate" title={i.description}>
                    {i.description}{" "}
                    <span className="text-xs text-muted-foreground">
                      {i.number}/{i.total}
                      {i.categoryName && ` · ${i.categoryName}`}
                    </span>
                  </span>
                  {!i.posted && <Pill paid={false} />}
                  <span className="tabular-nums">{formatBRL(i.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div>
        <SubHead label="Gastos previstos" total={data.planned.reduce((s, p) => s + p.amount, 0)} />
        <PlannedExpenseList items={data.planned} candidates={candidates} options={options} />
        <PlannedExpenseDialog
          month={data.month}
          options={options}
          trigger={
            <button type="button" className="mt-1 text-primary hover:underline">
              + Gasto previsto
            </button>
          }
        />
      </div>
      {data.debts.payable.length > 0 && (
        <div>
          <SubHead label="A pagar" total={data.debts.payable.reduce((s, d) => s + d.remaining, 0)} />
          <DebtList debts={data.debts.payable} />
        </div>
      )}
      <Link href="/planning/recurring" className="inline-block text-primary hover:underline">
        Recorrentes →
      </Link>
    </div>
  );
}

/** Open debts due in the month, with what is still to come. */
function DebtList({ debts }: { debts: PlanMonth["debts"]["payable"] }) {
  return (
    <ul className="divide-y divide-divider">
      {debts.map((d) => (
        <li key={d.id} className="flex items-center gap-2 py-1.5">
          <span className="min-w-0 flex-1 truncate">
            {d.name} {d.dueDate && <span className="text-xs text-muted-foreground">vence {formatShortDate(d.dueDate)}</span>}
          </span>
          <span className="tabular-nums">{formatBRL(d.remaining)}</span>
        </li>
      ))}
      <li className="py-1.5 text-xs">
        <Link href="/transactions/debts" className="text-primary hover:underline">
          A receber e a pagar →
        </Link>
      </li>
    </ul>
  );
}

function SubHead({ label, total }: { label: string; total: number }) {
  return (
    <h3 className="mb-1 flex justify-between text-xs tracking-wide text-muted-foreground uppercase">
      <span>{label}</span>
      <span className="tabular-nums">{formatBRL(total)}</span>
    </h3>
  );
}

function Pill({ paid }: { paid: boolean }) {
  return paid ? (
    <span className="rounded-full bg-positive-soft px-2 text-[11px] text-positive">pago</span>
  ) : (
    <span className="rounded-full bg-muted px-2 text-[11px] text-muted-foreground">previsto</span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-1.5 text-muted-foreground">{children}</p>;
}

function SectionHead({ id, title, total }: { id: string; title: string; total: number }) {
  return (
    <h2 id={id} className="flex scroll-mt-6 items-baseline gap-2 text-[15px] font-semibold">
      <span className="flex-1">{title}</span>
      <span className={`text-[17px] font-medium tabular-nums ${total < 0 ? "text-negative" : ""}`}>{formatBRL(total)}</span>
    </h2>
  );
}

/** "1.234,56" without the currency, for the compact amounts under the bars. */
const plain = (cents: number) => formatBRL(cents).replace("R$", "").trim();

/** "jul/27". */
const shortYm = (ym: YearMonth) => `${monthShort(ym)}/${ym.slice(2, 4)}`;

/** Guardar: what the month can set aside, split among the funds in line. */
function FundsCard({ data, past, outlook }: { data: PlanMonth; past: boolean; outlook: FundOutlook | null }) {
  const short = !past && data.capacity < data.asked;
  return (
    <section aria-labelledby="guardar" className="card">
      <SectionHead id="guardar" title={past ? "Guardou" : "Guardar"} total={data.plan.save} />
      <p className="mt-0.5 text-xs text-muted-foreground">
        {past
          ? "O que entrou em cada fundo no mês: compras − vendas dos ativos dele."
          : "O que cabe no mês vai para os fundos nesta ordem: cada um leva o que pede até acabar. Use as setas para mudar a ordem."}
      </p>
      {short && (
        <p className="mt-2.5 rounded-lg border border-divider bg-sunken px-3 py-2 text-[13px]">
          {data.capacity <= 0 ? (
            <>Nem o gasto alvo cabe este mês, então nada sobra para os fundos.</>
          ) : (
            <>
              Cabem <b className="font-medium tabular-nums">{plain(data.capacity)}</b> dos <span className="tabular-nums">{plain(data.asked)}</span> que os fundos
              pedem; quem está mais acima na fila recebe primeiro.
            </>
          )}
          {data.plan.carry < 0 && <> {shortMonth(shiftYearMonth(data.month, -1))[0]!.toUpperCase() + shortMonth(shiftYearMonth(data.month, -1)).slice(1)} passou {plain(-data.plan.carry)}, que sai daqui.</>}
        </p>
      )}
      {data.funds.length === 0 ? (
        <Empty>Nenhum fundo.</Empty>
      ) : (
        <ul className="mt-1 divide-y divide-divider">
          {data.funds.map((f, i) => (
            <FundRow key={f.id} fund={f} position={i + 1} last={i === data.funds.length - 1} past={past} outlook={outlook} target={data.target.amount} />
          ))}
        </ul>
      )}
      <Link href="/net-worth#fundos" className="mt-2 inline-block text-[13px] text-primary hover:underline">
        Fundos em Patrimônio →
      </Link>
    </section>
  );
}

/** A fund in line: what it gets of what it asks, the month's deposits, its target and when it gets there. */
function FundRow({
  fund,
  position,
  last,
  past,
  outlook,
  target,
}: {
  fund: FundInMonth;
  position: number;
  last: boolean;
  past: boolean;
  outlook: FundOutlook | null;
  target: number;
}) {
  const { monthly } = fund;
  const reached = monthly.status === "reached";
  const pct = fund.targetAmount ? Math.min(100, (fund.balance / fund.targetAmount) * 100) : null;
  const monthPct = fund.suggested > 0 ? Math.min(100, (fund.deposited / fund.suggested) * 100) : fund.deposited > 0 ? 100 : 0;
  const planArrival = outlook?.plan.arrival.get(fund.id) ?? null;
  const realArrival = outlook?.real.arrival.get(fund.id) ?? null;
  const lever = outlook?.levers.get(fund.id);
  const edit = (text: string) => (
    <FundDialog
      fund={fund}
      trigger={
        <button type="button" className="text-primary hover:underline">
          {text}
        </button>
      }
    />
  );

  return (
    <li className="grid grid-cols-[auto_1fr] gap-x-3 py-3.5">
      <FundOrder id={fund.id} name={fund.name} position={position} last={last} />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: fund.color }} />
          <span className="min-w-0 flex-1 truncate font-medium">{fund.name}</span>
          {reached ? (
            <span className="text-sm text-positive">alvo atingido</span>
          ) : past ? (
            <span className="tabular-nums">{plain(fund.deposited)}</span>
          ) : (
            <span className="tabular-nums">
              {plain(fund.suggested)} <span className="text-xs text-muted-foreground">de {plain(monthly.amount)}</span>
            </span>
          )}
        </div>

        {!past && !reached && (fund.suggested > 0 || fund.deposited > 0) && (
          <div className="mt-1.5 grid grid-cols-[1fr_auto] items-center gap-x-3 text-xs tabular-nums">
            <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-bar-soft">
              <span className="block h-full rounded-full" style={{ width: `${monthPct}%`, backgroundColor: fund.color }} />
            </div>
            {fund.deposited > fund.suggested ? (
              <span className="text-positive">guardou {plain(fund.deposited)} · além do que cabia</span>
            ) : (
              <span className="text-muted-foreground">
                guardou {plain(fund.deposited)}
                {fund.suggested > fund.deposited && <> · falta {plain(fund.suggested - fund.deposited)}</>}
              </span>
            )}
          </div>
        )}
        {!past && !reached && fund.suggested === 0 && monthly.amount > 0 && position > 1 && (
          <p className="mt-1 text-xs text-muted-foreground">espera os fundos acima na fila</p>
        )}
        {!reached && monthly.rule !== "deadline" && monthly.amount === 0 && (
          <p className="mt-1 text-xs text-muted-foreground">pede 0/mês · {edit("definir quanto por mês")}</p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="text-muted-foreground tabular-nums">
            {fund.targetAmount === null
              ? `${formatBRL(fund.balance)} · sem alvo`
              : `${formatBRL(fund.balance)} de ${formatBRL(fund.targetAmount)}${fund.targetMonth ? ` · prazo ${shortYm(fund.targetMonth)}` : " · sem prazo"}`}
          </span>
          {!past && !reached && fund.targetAmount !== null && (
            <>
              <Arrival label="no plano" month={planArrival} deadline={fund.targetMonth} />
              {realArrival !== planArrival && <Arrival label="no ritmo real" month={realArrival} deadline={fund.targetMonth} real />}
            </>
          )}
          <span className="ml-auto">{edit("Editar")}</span>
        </div>
        {pct !== null && (
          <div aria-hidden className="mt-1.5 h-1 overflow-hidden rounded-full bg-bar-soft">
            <span className="block h-full rounded-full opacity-45" style={{ width: `${pct}%`, backgroundColor: fund.color }} />
          </div>
        )}

        {!past && !reached && fund.targetMonth && lever !== undefined && lever !== 0 && (
          <p className="mt-2 rounded-lg bg-warning-soft px-2.5 py-1.5 text-xs text-warning">
            {lever === null ? (
              <>Nenhum corte realista chega em {shortYm(fund.targetMonth)}: {edit("mude o prazo ou o alvo")}.</>
            ) : (
              <>
                Para chegar em {shortYm(fund.targetMonth)}: gasto alvo <b className="font-medium tabular-nums">{plain(lever)}/mês menor</b> ({plain(Math.max(0, target - lever))}) ·{" "}
                <a href="#alvo" className="underline">
                  ajustar alvo
                </a>{" "}
                ou {edit(planArrival ? `mudar prazo para ${shortYm(planArrival)}` : "mudar o prazo")}
              </>
            )}
          </p>
        )}
      </div>
    </li>
  );
}

/** "no plano chega jul/27", warned when past the deadline. */
function Arrival({ label, month, deadline, real = false }: { label: string; month: YearMonth | null; deadline: YearMonth | null; real?: boolean }) {
  const late = month === null || (deadline !== null && month > deadline);
  const tone = !late ? "bg-positive-soft text-positive" : real ? "bg-negative-soft text-negative" : "bg-warning-soft text-warning";
  return (
    <span className={`rounded-full px-2 text-[11px] ${tone}`}>
      {label} {month ? `chega ${shortYm(month)}` : "não chega em 5 anos"}
    </span>
  );
}

/** The day-to-day: the target, what is left of it, and the caps that break it down. */
function SpendingCard({ data, past }: { data: PlanMonth; past: boolean }) {
  const { plan, target } = data;
  const used = plan.free > 0 ? Math.min(100, (plan.spent / plan.free) * 100) : plan.spent > 0 ? 100 : 0;
  const days = Number(addDays(monthRange(data.month).end, -1).slice(8, 10));
  const day = data.today ? Number(data.today.slice(8, 10)) : null;
  const max = Math.max(1, ...data.caps.filter((c) => c.parentId === null).map((c) => c.spent));
  const monthName = shortMonth(data.month);
  const capsTotal = data.caps.filter((c) => c.parentId === null && c.cap !== null).reduce((s, c) => s + (c.cap ?? 0), 0);
  const below = target.average - target.amount;

  return (
    <section aria-labelledby="alvo" className="card">
      <div className="flex items-baseline gap-2">
        <h2 id="alvo" className="flex-1 scroll-mt-6 text-[15px] font-semibold">
          Gasto do dia a dia
        </h2>
        {day && (
          <span className="text-xs text-muted-foreground">
            dia {day} de {days}
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs text-muted-foreground">{past ? "Livre no mês" : "Alvo do mês"}</span>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            {past ? (
              <span className="text-[22px] font-medium tabular-nums">{plain(plan.free)}</span>
            ) : (
              <TargetEditor month={data.month} monthName={monthName} value={target.value} amount={target.amount} average={target.average} />
            )}
            {!past && target.value?.source === "month" && (
              <TargetMonthBadge month={data.month} monthShort={monthShort(data.month)} defaultAmount={target.value.defaultAmount} />
            )}
          </div>
          {!past && plan.free < target.amount && (
            <p className="mt-1 text-xs text-warning tabular-nums">o mês tinha {plain(Math.max(0, plan.free))} para o dia a dia</p>
          )}
        </div>
        <div className="text-right">
          <span className="text-xs text-muted-foreground">{plan.left < 0 ? (past ? "Faltou" : "Passou") : past ? "Sobrou" : "Restam"}</span>
          <p className={`text-[28px] leading-tight font-medium tabular-nums ${plan.left < 0 ? "text-negative" : ""}`}>{plain(Math.abs(plan.left))}</p>
          <p className="text-xs text-muted-foreground tabular-nums">de {plain(Math.max(0, plan.free))} do mês</p>
        </div>
      </div>
      <div aria-hidden className="mt-2.5 mb-1 h-1.5 overflow-hidden rounded-full bg-bar-soft">
        <span className={`block h-full rounded-full ${plan.left < 0 ? "bg-negative" : "bg-primary"}`} style={{ width: `${used}%` }} />
      </div>
      <p className="flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>gasto {plain(plan.spent)}</span>
        {day && day < days && plan.spent > 0 && <span>no ritmo para ~{plain(Math.round((plan.spent / day) * days))} no mês</span>}
      </p>

      {!past && (
        <div className="mt-3 space-y-1.5 rounded-lg border border-divider bg-sunken px-3 py-2 text-[13px]">
          {data.overSaved > 0 && (
            <p>
              Você guardou <b className="font-medium tabular-nums">{plain(data.overSaved)}</b> além do que cabia (
              <span className="tabular-nums">{plain(Math.max(0, data.capacity))}</span>): isso saiu do dinheiro do dia a dia, que ficou em{" "}
              <span className="tabular-nums">{plain(Math.max(0, plan.free))}</span>.
            </p>
          )}
          {data.capacity < 0 ? (
            <p>
              Nem o gasto alvo cabe este mês: depois dos fixos sobram <b className="font-medium tabular-nums">{plain(Math.max(0, data.capacity + target.amount))}</b>{" "}
              para o dia a dia, faltam <span className="tabular-nums">{plain(-data.capacity)}</span> para o alvo.
            </p>
          ) : !target.value ? (
            <p>Sem alvo definido, o plano usa a sua média real ({plain(target.average)}). Mirar um pouco abaixo dela é o que libera dinheiro para os fundos.</p>
          ) : below > 0 ? (
            <p>
              Sua média real é <b className="font-medium tabular-nums">{plain(target.average)}</b>. Mirando {plain(target.amount)}, cabem{" "}
              <b className="font-medium tabular-nums">{plain(below)} a mais por mês</b> para os fundos.
            </p>
          ) : (
            <p>Seu alvo está na média real ({plain(target.average)}) ou acima: baixá-lo é o que libera dinheiro para os fundos.</p>
          )}
          {data.slack > 0 && <p>Este mês há uma folga de {plain(data.slack)} além do alvo.</p>}
        </div>
      )}

      <h3 className="mt-4 mb-1 flex flex-wrap justify-between gap-x-3 text-[13px] font-medium">
        <span>Tetos por categoria</span>
        {capsTotal > 0 && !past && (
          <span className="text-xs font-normal text-muted-foreground tabular-nums">
            somam {plain(capsTotal)} de {plain(target.amount)}
            {target.amount > capsTotal && ` · ${plain(target.amount - capsTotal)} sem teto`}
          </span>
        )}
      </h3>
      {data.caps.length === 0 ? (
        <Empty>Nenhum gasto no dia a dia ainda.</Empty>
      ) : (
        <ul className="divide-y divide-divider text-sm">
          {data.caps.map((c) => (
            <CapItem key={c.categoryId} cap={c} month={data.month} monthName={monthName} max={max} />
          ))}
        </ul>
      )}
      {data.uncapped.length > 0 && (
        <div className="mt-3">
          <NewCapEditor month={data.month} monthName={monthName} categories={data.uncapped} />
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Os tetos detalham o alvo; o de uma categoria inclui as subcategorias. Fixos, parcelas e o que um fundo pagou ficam de fora.
      </p>
    </section>
  );
}

function CapItem({ cap, month, monthName, max }: { cap: PlanCap; month: YearMonth; monthName: string; max: number }) {
  const over = cap.cap !== null && cap.spent > cap.cap;
  const pct = cap.cap !== null ? (cap.cap > 0 ? Math.min(100, (cap.spent / cap.cap) * 100) : 100) : (cap.spent / max) * 100;
  const transactionsHref = `/transactions?${new URLSearchParams({ m: month, category: cap.categoryId })}`;

  return (
    <li className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 ${cap.parentId ? "pl-5" : ""}`}>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: cap.color }} />
        <Link href={transactionsHref} className="hover:underline">
          {cap.name}
        </Link>
        {cap.cap !== null && (
          <span className={`text-xs ${over ? "text-negative" : "text-muted-foreground"}`}>
            {over ? `passou ${plain(cap.spent - cap.cap)}` : `restam ${plain(cap.cap - cap.spent)}`}
          </span>
        )}
        {cap.value?.source === "month" && (
          <MonthBadge month={month} monthShort={monthName.slice(0, 3)} categoryId={cap.categoryId} defaultAmount={cap.value.defaultAmount} />
        )}
      </span>
      <span className="flex items-center gap-1.5 tabular-nums">
        <span className={over ? "text-negative" : ""}>{plain(cap.spent)}</span>
        {cap.cap !== null && <span className="text-muted-foreground">/</span>}
        <CapEditor
          month={month}
          monthName={monthName}
          categoryId={cap.categoryId}
          name={cap.name}
          value={cap.value}
          hints={{ average: cap.average, lastMonth: cap.lastMonth }}
        />
      </span>
      <div aria-hidden className="col-span-2 h-1.5 overflow-hidden rounded-full bg-bar-soft">
        <span className={`block h-full rounded-full ${over ? "bg-negative" : cap.cap !== null ? "bg-primary" : "bg-faint"}`} style={{ width: `${pct}%` }} />
      </div>
    </li>
  );
}
