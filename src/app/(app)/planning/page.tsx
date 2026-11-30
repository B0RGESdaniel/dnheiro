import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MonthNav } from "@/components/page-header";
import { AddCap, MonthBadge, RemoveCap } from "@/features/budget/components/budget-editor";
import { AddCapButton, AmountInput, Chevron, Op, PlanStrip, ResetLine, SaveCarryButton } from "@/features/budget/components/plan-editor";
import { getPlanMonth, linkCandidates, type Carry, type FundInMonth, type PlanCap, type PlanMonth } from "@/features/budget/plan-queries";
import { SalaryCard } from "@/features/income/components/salary-card";
import { PAYCHECK_LABEL } from "@/features/income/income";
import { getSalary } from "@/features/income/queries";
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

type Scope = "default" | "month";

function href(month: YearMonth, scope: Scope): string {
  const params = new URLSearchParams({ m: month });
  if (scope === "month") params.set("scope", "month");
  return `/planning?${params}`;
}

const shortMonth = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;

/** "jun/2027". */
const deadlineLabel = (ym: YearMonth) => `${shortMonth(ym).slice(0, 3)}/${ym.slice(0, 4)}`;

const FREE_SWATCH = "bg-[color-mix(in_oklch,var(--primary)_30%,var(--bar-soft))]";

async function BudgetView({ searchParams }: Pick<PageProps<"/planning">, "searchParams">) {
  await requireSession();
  const { m, scope: rawScope } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const scope: Scope = rawScope === "month" ? "month" : "default";
  const target = scope === "month" ? month : null;
  const data = await getPlanMonth(month);
  const [categories, projects, candidates, salary] = await Promise.all([
    listCategoryOptions(),
    listProjectOptions(),
    linkCandidates(data.planned),
    getSalary(),
  ]);
  const options: PlannedOptions = { categories: categories.map(({ id, name }) => ({ id, name })), projects };
  const { plan } = data;
  const past = month < currentYearMonth();
  const label = formatYearMonth(month);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <MonthNav prev={href(shiftYearMonth(month, -1), scope)} next={href(shiftYearMonth(month, 1), scope)} className="capitalize sm:min-w-52">
          {label}
        </MonthNav>
        <nav aria-label="Onde salvar" className="ml-auto inline-flex rounded-lg border border-border bg-card p-0.5 text-sm">
          {(["default", "month"] as const).map((s) => (
            <Link
              key={s}
              href={href(month, s)}
              aria-current={scope === s ? "page" : undefined}
              className="rounded-md px-3 py-1 text-muted-foreground aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium aria-[current=page]:text-primary"
            >
              {s === "default" ? "Todo mês" : <>Só em {shortMonth(month)}</>}
            </Link>
          ))}
        </nav>
      </header>

      <PlanStrip
        carry={data.carry ? { tile: <CarryTile carry={data.carry} month={month} />, panel: <CarryPanel data={data} carry={data.carry} /> } : undefined}
        income={{ tile: <IncomeTile data={data} />, panel: <IncomePanel data={data} /> }}
        fixed={{
          panel: <FixedPanel data={data} options={options} candidates={Object.fromEntries(candidates)} />,
          tile: (
          <Tile
            swatch="bg-soft"
            label={
              <>
                Fixos <Chevron />
              </>
            }
            value={plan.fixed}
            sub={`${count(data.recurring.length, "recorrente")} · ${count(data.installments.length, "parcela")}${data.planned.length > 0 ? ` · ${count(data.planned.length, "previsto")}` : ""}`}
          />
          ),
        }}
        rest={
          <>
            <Op>−</Op>
            <a href="#guardar" className="rounded-lg px-2.5 py-2 hover:bg-muted">
              <Tile swatch="bg-primary" label="Guardar" value={plan.save} sub={`guardado ${formatBRL(data.saved)}`} />
            </a>
            <Op>=</Op>
            <a href="#livre" className="rounded-lg px-2.5 py-2 hover:bg-muted">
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
        }
        bar={<SplitBar plan={plan} />}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid gap-4">
          <FundsCard data={data} target={target} label={label} />
          <SalaryCard salary={salary} categories={options.categories} year={Number(month.slice(0, 4))} />
        </div>
        <FreeCard data={data} target={target} label={label} past={past} />
      </div>
    </div>
  );
}

/** "restam R$ X", or "passou R$ X" past what the month had ("sobrou" / "faltou" once it's over). */
const leftText = (left: number, past: boolean) =>
  left < 0 ? `${past ? "faltou" : "passou"} ${formatBRL(-left)}` : `${past ? "sobrou" : "restam"} ${formatBRL(left)}`;

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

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
      label={
        <>
          Vindo de {monthShort(shiftYearMonth(month, -1))} <Chevron />
        </>
      }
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
        carry.amount > 0 &&
        data.funds.length > 0 && (
          <p className="mt-3 rounded-lg border border-divider bg-sunken px-3 py-2 text-[13px]">
            Já está no Livre. Quer guardar? Soma ao Guardar do fundo só neste mês:{" "}
            {data.funds.map((f, i) => (
              <span key={f.id}>
                {i > 0 && " · "}
                <SaveCarryButton
                  budgetKey={{ month: data.month, kind: "reserve", categoryId: null, reserveId: f.id }}
                  cents={f.monthly.amount + carry.amount}
                >
                  guardar em {f.name}
                </SaveCarryButton>
              </span>
            ))}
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
      label={
        <>
          Renda <Chevron />
        </>
      }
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
          Sem salário informado, a renda é só o que entrou. Informe o salário em <a href="#salary" className="text-primary hover:underline">Salário, férias e 13º</a>.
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
      <div className="mt-1 flex justify-between border-t border-border pt-2 font-medium">
        <span>Renda do mês</span>
        <span className="tabular-nums">{formatBRL(data.plan.income)}</span>
      </div>
    </div>
  );
}

function SplitBar({ plan }: { plan: PlanMonth["plan"] }) {
  const parts = [
    { value: -plan.carry, className: "bg-negative-strong opacity-60" },
    { value: plan.fixed, className: "bg-soft" },
    { value: plan.save, className: "bg-primary" },
    { value: Math.max(0, plan.free), className: FREE_SWATCH },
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
      <Link href="/planning/recurring" className="inline-block text-primary hover:underline">
        Recorrentes →
      </Link>
    </div>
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

function FundsCard({ data, target, label }: { data: PlanMonth; target: string | null; label: string }) {
  return (
    <section aria-labelledby="guardar" className="card">
      <SectionHead id="guardar" title="Guardar" total={data.plan.save} />
      <p className="mt-0.5 text-xs text-muted-foreground">O que cada fundo pede no mês. Guardado = compras − vendas dos ativos do fundo.</p>
      {data.funds.length === 0 ? (
        <Empty>Nenhum fundo.</Empty>
      ) : (
        <ul className="mt-2 divide-y divide-divider">
          {data.funds.map((f) => (
            <FundRow key={f.id} fund={f} month={data.month} target={target} label={label} />
          ))}
        </ul>
      )}
      <Link href="/net-worth#fundos" className="mt-3 inline-block text-sm text-primary hover:underline">
        Fundos →
      </Link>
    </section>
  );
}

function FundRow({ fund, month, target, label }: { fund: FundInMonth; month: YearMonth; target: string | null; label: string }) {
  const { monthly } = fund;
  // A deadline fund recalculates every month: what is typed holds only for the month on screen.
  const lineMonth = monthly.rule === "deadline" ? month : target;
  const key = { kind: "reserve" as const, categoryId: null, reserveId: fund.id };
  const pct = fund.targetAmount ? Math.min(100, (fund.balance / fund.targetAmount) * 100) : null;
  const missing = monthly.amount - fund.deposited;

  const rule =
    fund.targetAmount === null
      ? "Sem alvo"
      : fund.targetMonth === null
        ? `Alvo ${formatBRL(fund.targetAmount)} · sem prazo`
        : `${formatBRL(fund.targetAmount)} até ${deadlineLabel(fund.targetMonth)}${monthly.monthsLeft ? ` · ${monthly.monthsLeft === 1 ? "último mês" : `${monthly.monthsLeft} meses`}` : ""}`;

  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3">
      <div className="min-w-0">
        <span className="flex items-center gap-2 font-medium">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: fund.color }} />
          {fund.name}
        </span>
        <span className="text-xs text-muted-foreground">{rule}</span>
      </div>
      <div className="flex flex-col items-end gap-0.5">
        {monthly.status === "reached" ? (
          <span className="text-sm text-positive">alvo atingido</span>
        ) : (
          <AmountInput
            key={`${lineMonth}:${monthly.amount}`}
            budgetKey={{ month: lineMonth, ...key }}
            label={`Quanto guardar por mês em ${fund.name}`}
            cents={monthly.amount}
            className="w-24"
          />
        )}
        <FundSource fund={fund} month={month} label={label} reset={key} />
      </div>
      {pct !== null && (
        <div aria-hidden className="col-span-2 h-1.5 overflow-hidden rounded-full bg-bar-soft">
          <span className="block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: fund.color }} />
        </div>
      )}
      <div className="col-span-2 flex flex-wrap justify-between gap-x-4 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {formatBRL(fund.balance)}
          {fund.targetAmount ? ` de ${formatBRL(fund.targetAmount)} · ${Math.round(pct ?? 0)}%` : " guardados"}
        </span>
        {monthly.amount > 0 &&
          (missing <= 0 ? (
            <span className="text-positive">guardou {formatBRL(fund.deposited)} no mês</span>
          ) : (
            <span>
              guardou {formatBRL(fund.deposited)} · falta <span className="font-medium text-soft tabular-nums">{formatBRL(missing)}</span>
            </span>
          ))}
      </div>
    </li>
  );
}

/** Where the fund's amount comes from: calculated, typed for every month or only for this one. */
function FundSource({
  fund,
  month,
  label,
  reset,
}: {
  fund: FundInMonth;
  month: YearMonth;
  label: string;
  reset: { kind: "reserve"; categoryId: null; reserveId: string };
}) {
  const { monthly, value } = fund;
  if (monthly.status === "reached") return null;
  if (monthly.rule === "deadline") {
    if (value?.source !== "month") return <span className="text-xs text-muted-foreground">calculado</span>;
    return (
      <span className="text-xs text-muted-foreground">
        só em {shortMonth(month)} · <ResetLine budgetKey={{ month, ...reset }}>voltar a {formatBRL(monthly.suggested ?? 0)}</ResetLine>
      </span>
    );
  }
  if (value?.source === "month") {
    return (
      <MonthBadge
        month={month}
        monthLabel={label}
        defaultText={value.defaultAmount === null ? null : formatBRL(value.defaultAmount)}
        reset={{ kind: "line", key: reset }}
      />
    );
  }
  return <span className="text-xs text-muted-foreground">{value ? "por mês" : "nada definido"}</span>;
}

function FreeCard({ data, target, label, past }: { data: PlanMonth; target: string | null; label: string; past: boolean }) {
  const { plan } = data;
  const used = plan.free > 0 ? Math.min(100, (plan.spent / plan.free) * 100) : plan.spent > 0 ? 100 : 0;
  const days = Number(addDays(monthRange(data.month).end, -1).slice(8, 10));
  const max = Math.max(1, ...data.caps.filter((c) => c.parentId === null).map((c) => c.spent));

  return (
    <section aria-labelledby="livre" className="card">
      <SectionHead id="livre" title="Livre para o mês" total={plan.free} />
      <div className="mt-3 flex items-end justify-between gap-4">
        <div>
          <span className="text-xs text-muted-foreground">{plan.left < 0 ? (past ? "Faltou" : "Passou") : past ? "Sobrou" : "Restam"}</span>
          <p className={`text-[28px] leading-tight font-medium tabular-nums ${plan.left < 0 ? "text-negative" : ""}`}>{formatBRL(Math.abs(plan.left))}</p>
        </div>
        <p className="text-right text-xs text-muted-foreground">
          gasto {formatBRL(plan.spent)}
          {data.today && (
            <>
              <br />
              dia {Number(data.today.slice(8, 10))} de {days}
            </>
          )}
        </p>
      </div>
      <div aria-hidden className="mt-1.5 mb-3 h-1.5 overflow-hidden rounded-full bg-bar-soft">
        <span className={`block h-full rounded-full ${plan.left < 0 ? "bg-negative" : "bg-primary"}`} style={{ width: `${used}%` }} />
      </div>
      {data.caps.length === 0 ? (
        <Empty>Nenhum gasto no dia a dia ainda.</Empty>
      ) : (
        <ul className="divide-y divide-divider text-sm">
          {data.caps.map((c) => (
            <CapItem key={c.categoryId} cap={c} month={data.month} target={target} label={label} max={max} average={c.average} />
          ))}
        </ul>
      )}
      {data.uncapped.length > 0 && (
        <div className="mt-3">
          <AddCap target={target} categories={data.uncapped} />
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Tetos são opcionais. O de uma categoria inclui as subcategorias; fixos, parcelas e o que um fundo pagou ficam de fora.
      </p>
    </section>
  );
}

function CapItem({
  cap,
  month,
  target,
  label,
  max,
  average,
}: {
  cap: PlanCap;
  month: YearMonth;
  target: string | null;
  label: string;
  max: number;
  average: number;
}) {
  const key = { kind: "cap" as const, categoryId: cap.categoryId, reserveId: null };
  const over = cap.cap !== null && cap.spent > cap.cap;
  const pct = cap.cap !== null ? (cap.cap > 0 ? Math.min(100, (cap.spent / cap.cap) * 100) : 100) : (cap.spent / max) * 100;
  const removable = cap.value && (target === null ? cap.value.source === "default" : cap.value.source === "month");
  const transactionsHref = `/transactions?${new URLSearchParams({ m: month, category: cap.categoryId })}`;

  return (
    <li className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 ${cap.parentId ? "pl-5" : ""}`}>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: cap.color }} />
        <Link href={transactionsHref} className="hover:underline">
          {cap.name}
        </Link>
        {cap.cap === null ? (
          <AddCapButton budgetKey={{ month: target, ...key }} cents={average || cap.spent} name={cap.name} />
        ) : (
          <span className={`text-xs ${over ? "text-negative" : "text-muted-foreground"}`}>
            {over ? `passou ${formatBRL(cap.spent - cap.cap)}` : `restam ${formatBRL(cap.cap - cap.spent)}`}
          </span>
        )}
        {cap.value?.source === "month" && (
          <MonthBadge
            month={month}
            monthLabel={label}
            defaultText={cap.value.defaultAmount === null ? null : formatBRL(cap.value.defaultAmount)}
            reset={{ kind: "line", key }}
          />
        )}
      </span>
      <span className="flex items-center gap-1.5 tabular-nums">
        <span className={over ? "text-negative" : ""}>{formatBRL(cap.spent)}</span>
        {cap.cap !== null && (
          <>
            <span className="text-muted-foreground">/</span>
            <AmountInput key={`${target}:${cap.cap}`} budgetKey={{ month: target, ...key }} label={`Teto de ${cap.name}`} cents={cap.cap} className="w-16" />
            {removable && <RemoveCap target={target} categoryId={cap.categoryId} name={cap.name} />}
          </>
        )}
      </span>
      <div aria-hidden className="col-span-2 h-1.5 overflow-hidden rounded-full bg-bar-soft">
        <span className={`block h-full rounded-full ${over ? "bg-negative" : cap.cap !== null ? "bg-primary" : "bg-faint"}`} style={{ width: `${pct}%` }} />
      </div>
    </li>
  );
}
