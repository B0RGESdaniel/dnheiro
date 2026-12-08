import Link from "next/link";
import { Suspense } from "react";
import { BigAmount, DetailPanel, LoadingWithPanel, PanelFigure, PanelNote, PanelProp, PanelProps, PanelSection, PanelTop, PropValue } from "@/components/detail-panel";
import { ColorDot } from "@/components/color-dot";
import { HoldingGoalProp } from "@/features/goals/components/goal-controls";
import { listGoalOptions, listHoldingGoalLabels, listHoldingOptions, type GoalOption, type HoldingOption } from "@/features/goals/queries";
import { DistributionBar } from "@/features/investments/components/distribution-bar";
import { LiquidityCell } from "@/features/investments/components/liquidity-cell";
import { EarningsChart, InvestedChart, type PerformanceMode } from "@/features/investments/components/performance-chart";
import {
  allocation,
  assetClassLabel,
  ALLOCATION_VIEW_LABELS,
  availableRanges,
  bucketUnitOf,
  earningsBuckets,
  incomeSince,
  institutionLabel,
  liquidityOf,
  movementKind,
  performanceSeries,
  yieldOf,
  type AllocationView,
  type Movement,
  type MovementKind,
} from "@/features/investments/investments";
import { listDayTotals, listHoldingSnapshots, listMovements } from "@/features/investments/queries";
import { BalanceChart } from "@/features/net-worth/components/balance-chart";
import { RANGE_LABELS, RANGES, rangeStart, rateLabel, shortInvestmentName, type Range } from "@/features/net-worth/net-worth";
import { listInvestmentAccounts, listInvestments, type InvestmentAccount } from "@/features/net-worth/queries";
import type { Investment } from "@/db/schema";
import { addMonths, formatIsoDate, formatShortDate, todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";

const MODE_LABELS: Record<PerformanceMode, string> = { balance: "Saldo", earned: "Rendimento" };
const VIEWS = Object.keys(ALLOCATION_VIEW_LABELS) as AllocationView[];

export default function InvestmentsPage({ searchParams }: PageProps<"/investments">) {
  return (
    <Suspense fallback={<LoadingWithPanel />}>
      <InvestmentsView searchParams={searchParams} />
    </Suspense>
  );
}

type State = { view: AllocationView; holding: string | null; range: Range; chart: PerformanceMode };

function hrefFor(state: State, change: Partial<State> = {}): string {
  const next = { ...state, ...change };
  const params = new URLSearchParams();
  if (next.view !== "share") params.set("view", next.view);
  if (next.holding) params.set("h", next.holding);
  if (next.range !== "3m") params.set("range", next.range);
  if (next.chart !== "balance") params.set("chart", next.chart);
  const query = params.toString();
  return query ? `/investments?${query}` : "/investments";
}

/** For `title`, which privacy mode can't reach (only shows on hover). */
const signedText = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const signed = (cents: number) => (
  <>
    {cents > 0 && "+"}
    <Money cents={cents} />
  </>
);
const tone = (cents: number) => (cents < 0 ? "text-negative" : cents > 0 ? "text-positive" : "");
const percent = (ratio: number) =>
  `${Math.abs(ratio * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const isActive = (h: Investment) => h.balance > 0 && h.status !== "TOTAL_WITHDRAWAL";

/** "CDB 115% do CDI" for fixed income with a rate; the ticker or a short name otherwise. */
function holdingTitle(h: Investment): string {
  const rate = rateLabel(h);
  return h.type === "FIXED_INCOME" && rate ? `${assetClassLabel(h)} ${rate}` : shortInvestmentName(h.name);
}

async function InvestmentsView({ searchParams }: Pick<PageProps<"/investments">, "searchParams">) {
  await requireSession();
  const params = await searchParams;
  const today = todayInSaoPaulo();
  const [holdings, brokerage, movements, days, goalLabels, holdingOptions, goalOptions] = await Promise.all([
    listInvestments(),
    listInvestmentAccounts(),
    listMovements(),
    listDayTotals(),
    listHoldingGoalLabels(),
    listHoldingOptions(),
    listGoalOptions(),
  ]);
  const active = holdings.filter(isActive).sort((a, b) => b.balance - a.balance);
  const state: State = {
    view: VIEWS.includes(params.view as AllocationView) ? (params.view as AllocationView) : "share",
    holding: typeof params.h === "string" && holdings.some((h) => h.id === params.h) ? params.h : null,
    range: RANGES.includes(params.range as Range) ? (params.range as Range) : "3m",
    chart: params.chart === "earned" ? "earned" : "balance",
  };

  const total = active.reduce((s, h) => s + h.balance, 0) + brokerage.reduce((s, a) => s + a.balance, 0);
  const ranges = days[0] ? availableRanges(days[0].date, today) : [...RANGES];
  const range = ranges.includes(state.range) ? state.range : "all";
  const series = performanceSeries({ days, movements, from: rangeStart(range, today) });
  const first = series[0];
  const last = series.at(-1);
  const income12 = incomeSince(movements, addMonths(today, -12));
  const liquidity = (h: Investment) => liquidityOf(h, today);
  const slices = allocation([
    ...active.map((h) => ({ label: assetClassLabel(h), balance: h.balance })),
    ...brokerage.map((a) => ({ label: "Conta de corretora", balance: a.balance })),
  ]);
  const selected = holdings.find((h) => h.id === state.holding);

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4">
        <div className="grid min-w-0 grid-cols-1 gap-8">
          <section aria-label="Investido" className="card tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="t-section">Investido</h2>
              <div className="ml-auto">
                <Segmented
                  label="Gráfico"
                  options={(["balance", "earned"] as const).map((chart) => ({ key: chart, label: MODE_LABELS[chart], href: hrefFor(state, { chart }) }))}
                  current={state.chart}
                />
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <BigAmount cents={total} />
              {first && last && series.length > 1 && (
                <span
                  title={`rendimento ${signedText(last.earned)} · aportes ${signedText(last.contributed)} desde ${formatShortDate(first.date)}`}
                  className={`rounded-full px-2 py-0.5 text-[13px] font-medium tabular-nums ${last.twr < 0 ? "bg-negative-soft text-negative" : "bg-positive-soft text-positive"}`}
                >
                  {last.twr < 0 ? "▼" : "▲"} {percent(last.twr)}
                </span>
              )}
            </div>
            {series.length > 1 ? (
              <div className="mt-3">
                {state.chart === "balance" ? (
                  <InvestedChart data={series} />
                ) : (
                  <EarningsChart data={earningsBuckets(series, bucketUnitOf(range), today)} unit={bucketUnitOf(range)} />
                )}
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-sunken px-3 py-6 text-center text-[13px] text-muted-foreground">
                O saldo é gravado a cada sincronização. O gráfico aparece a partir do segundo dia gravado.
              </p>
            )}
            {days[0] && (
              <div className="mt-3">
                <Segmented
                  label="Período"
                  options={RANGES.map((r) => ({ key: r, label: RANGE_LABELS[r], href: ranges.includes(r) ? hrefFor(state, { range: r }) : null }))}
                  current={range}
                  disabledTitle={`Histórico começa em ${formatShortDate(days[0].date)}`}
                />
              </div>
            )}
          </section>

          <section aria-label="Alocação" className="flat tabular-nums">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="t-section">Alocação</h2>
              <nav aria-label="Mostrar em" className="ml-auto inline-flex rounded-lg border border-border bg-sunken p-0.5 text-[12.5px]">
                {VIEWS.map((view) => (
                  <Link
                    key={view}
                    href={hrefFor(state, { view })}
                    scroll={false}
                    aria-current={state.view === view ? "true" : undefined}
                    className={`rounded-md px-2.5 py-0.5 ${state.view === view ? "bg-card text-foreground shadow-sm" : "text-soft hover:text-foreground"}`}
                  >
                    {ALLOCATION_VIEW_LABELS[view]}
                  </Link>
                ))}
              </nav>
            </div>
            {slices.length === 0 ? <p className="text-[13px] text-muted-foreground">Nenhuma aplicação com saldo.</p> : <DistributionBar slices={slices} view={state.view} />}
          </section>

          <section aria-label="Aplicações" className="flat tabular-nums">
            <h2 className="t-section flex justify-between">
              Aplicações <span>{active.length + brokerage.length}</span>
            </h2>
            <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-xs text-muted-foreground sm:grid-cols-[minmax(0,1fr)_7rem_10rem]">
              <span>Aplicação</span>
              <span className="text-right max-sm:hidden" title="Saldo menos o valor aplicado, sem contar aportes">
                Rendimento
              </span>
              <span className="text-right">Saldo</span>
            </div>
            {active.length + brokerage.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">Nenhuma aplicação com saldo.</p>
            ) : (
              <ul className="mt-1">
                {active.map((h) => (
                  <HoldingRow
                    key={h.id}
                    holding={h}
                    href={hrefFor(state, { holding: state.holding === h.id ? null : h.id })}
                    selected={state.holding === h.id}
                  />
                ))}
                {brokerage.map((account) => (
                  <BrokerageRow key={account.id} account={account} />
                ))}
              </ul>
            )}
          </section>
        </div>

        <DetailPanel title={"Aplicação"} closeHref={hrefFor(state, { holding: null })} hint="Clique numa aplicação para ver rendimento, liquidez, meta e movimentações.">
          {selected && (
            <HoldingDetail
              holding={selected}
              liquidity={liquidity(selected)}
              goal={goalLabels.get(selected.id) ?? null}
              option={holdingOptions.find((o) => o.id === selected.id) ?? null}
              goals={goalOptions}
              income={income12.get(selected.externalId) ?? 0}
              movements={movements.filter((m) => m.investmentExternalId === selected.externalId)}
            />
          )}
        </DetailPanel>
      </div>
    </div>
  );
}

const ROW = "-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_7rem_10rem]";

function HoldingRow({
  holding,
  href,
  selected,
}: {
  holding: Investment;
  href: string;
  selected: boolean;
}) {
  const profit = yieldOf(holding);
  return (
    <li className="border-t border-divider first:border-t-0">
      <Link href={href} scroll={false} aria-current={selected ? "true" : undefined} className={`${ROW} ${selected ? "bg-brand-soft" : "hover:bg-sunken"}`}>
        <span className="block min-w-0 truncate font-medium" title={holding.name}>
          {holdingTitle(holding)}
        </span>
        <span className={`text-right max-sm:hidden ${profit === null ? "text-muted-foreground" : tone(profit)}`}>{profit === null ? "—" : signed(profit)}</span>
        <span className="text-right font-medium"><Money cents={holding.balance} /></span>
      </Link>
    </li>
  );
}

/** An account treated as an investment; its panel is in Contas. */
function BrokerageRow({ account }: { account: InvestmentAccount }) {
  return (
    <li className="border-t border-divider first:border-t-0">
      <Link href={`/accounts?a=${account.id}`} className={`${ROW} hover:bg-sunken`}>
        <span className="flex min-w-0 items-center gap-1.5 font-medium">
          <ColorDot color={account.color} className="size-2" />
          <span className="truncate">{account.name}</span>
        </span>
        <span className="text-right text-muted-foreground max-sm:hidden">—</span>
        <span className="text-right font-medium"><Money cents={account.balance} /></span>
      </Link>
    </li>
  );
}

const MOVEMENT_LABELS: Record<MovementKind, string> = { buy: "Aplicação", sell: "Resgate", income: "Rendimento", tax: "Imposto" };

async function HoldingDetail({
  holding,
  liquidity,
  goal,
  option,
  goals,
  income,
  movements,
}: {
  holding: Investment;
  liquidity: string | null;
  goal: string | null;
  /** Null when it has no money left to allocate. */
  option: HoldingOption | null;
  goals: GoalOption[];
  income: number;
  movements: Movement[];
}) {
  const points = await listHoldingSnapshots(holding.externalId);
  const profit = yieldOf(holding);
  const firstBuy = movements.find((m) => movementKind(m) === "buy");
  return (
    <div className="tabular-nums">
      <PanelTop
        name={holdingTitle(holding)}
        label="Saldo líquido"
        figure={<PanelFigure cents={holding.balance} />}
        note={
          profit !== null && (
            <span className={tone(profit)}>
              rendeu {signed(profit)}
              {holding.investedAmount ? ` · ${pctOf(profit, holding.investedAmount)}` : ""}
            </span>
          )
        }
      />

      <PanelSection>
        {points.length > 1 ? (
          <>
            <BalanceChart data={points} />
            <PanelNote>Desde a primeira foto, em {formatShortDate(points[0]!.date)}.</PanelNote>
          </>
        ) : (
          <p className="text-[13px] text-muted-foreground">O gráfico aparece depois de duas sincronizações em dias diferentes.</p>
        )}
      </PanelSection>

      <PanelSection>
        <PanelProps>
          <PanelProp label="Meta">
            {option ? <HoldingGoalProp holding={option} label={goal} goals={goals} /> : <PropValue muted={!goal}>{goal ?? "Sem meta"}</PropValue>}
          </PanelProp>
          <PanelProp label="Liquidez">
            <LiquidityCell id={holding.id} label={liquidity} override={holding.liquidityOverride} />
          </PanelProp>
          <PanelProp label="Tipo">
            <PropValue>{assetClassLabel(holding)}</PropValue>
          </PanelProp>
          {institutionLabel(holding) && (
            <PanelProp label="Instituição">
              <PropValue>{institutionLabel(holding)}</PropValue>
            </PanelProp>
          )}
          {holding.investedAmount ? (
            <PanelProp label="Aplicado">
              <PropValue>
                <Money cents={holding.investedAmount} />
                {firstBuy && ` em ${formatIsoDate(firstBuy.date)}`}
              </PropValue>
            </PanelProp>
          ) : null}
          {holding.grossAmount && holding.grossAmount !== holding.balance ? (
            <PanelProp label="Bruto">
              <PropValue>
                <Money cents={holding.grossAmount} />
              </PropValue>
            </PanelProp>
          ) : null}
          {income > 0 && (
            <PanelProp label="Proventos 12 meses">
              <PropValue>
                <Money cents={income} />
              </PropValue>
            </PanelProp>
          )}
          {holding.dueDate && (
            <PanelProp label="Vence">
              <PropValue>{formatIsoDate(holding.dueDate)}</PropValue>
            </PanelProp>
          )}
        </PanelProps>
      </PanelSection>

      <PanelSection title="Movimentações" count={movements.length}>
        {movements.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma informada pelo banco.</p>
        ) : (
          <ul className="text-[13px]">
            {[...movements].reverse().map((m, i) => (
              <li key={`${m.date}-${i}`} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-2.5 py-1.5">
                <span className="text-muted-foreground">{formatShortDate(m.date)}</span>
                <span>{MOVEMENT_LABELS[movementKind(m)]}</span>
                <span>
                  <Money cents={m.amount} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
    </div>
  );
}

const pctOf = (part: number, whole: number) => `${((part / whole) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** A segmented control of links; an option without href shows dimmed, not clickable. */
function Segmented<K extends string>({
  label,
  options,
  current,
  disabledTitle,
}: {
  label: string;
  options: { key: K; label: string; href: string | null }[];
  current: K;
  disabledTitle?: string;
}) {
  return (
    <nav aria-label={label} className="inline-flex rounded-lg border border-border bg-sunken p-0.5 text-[12.5px]">
      {options.map((option) =>
        option.href === null ? (
          <span key={option.key} title={disabledTitle} className="rounded-md px-2.5 py-0.5 text-soft opacity-40">
            {option.label}
          </span>
        ) : (
          <Link
            key={option.key}
            href={option.href}
            scroll={false}
            aria-current={current === option.key ? "true" : undefined}
            className={`rounded-md px-2.5 py-0.5 ${current === option.key ? "bg-card text-foreground shadow-sm" : "text-soft hover:text-foreground"}`}
          >
            {option.label}
          </Link>
        ),
      )}
    </nav>
  );
}
