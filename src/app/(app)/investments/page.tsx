import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BigAmount, DetailPanel, PanelSection } from "@/components/detail-panel";
import { ColorDot } from "@/components/color-dot";
import { listHoldingGoalLabels } from "@/features/goals/queries";
import { DistributionBar } from "@/features/investments/components/distribution-bar";
import { GrowthChart } from "@/features/investments/components/growth-chart";
import { LiquidityCell } from "@/features/investments/components/liquidity-cell";
import {
  allocation,
  assetClassLabel,
  DIMENSION_LABELS,
  growthSeries,
  incomeSince,
  institutionLabel,
  liquidityBucket,
  liquidityOf,
  monthlyHistory,
  movementKind,
  yieldOf,
  type Dimension,
  type Movement,
  type MovementKind,
} from "@/features/investments/investments";
import { listDayTotals, listHoldingSnapshots, listMovements } from "@/features/investments/queries";
import { BalanceChart } from "@/features/net-worth/components/balance-chart";
import { rateLabel, shortInvestmentName } from "@/features/net-worth/net-worth";
import { listInvestmentAccounts, listInvestments, type InvestmentAccount } from "@/features/net-worth/queries";
import type { Investment } from "@/db/schema";
import { addMonths, currentYearMonth, formatDateTime, formatIsoDate, formatShortDate, formatYearMonth, shiftYearMonth, todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

/** Months in the growth chart. */
const CHART_MONTHS = 12;
const DIMENSIONS = Object.keys(DIMENSION_LABELS) as Dimension[];

export default function InvestmentsPage({ searchParams }: PageProps<"/investments">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <InvestmentsView searchParams={searchParams} />
    </Suspense>
  );
}

type State = { by: Dimension; holding: string | null };

function hrefFor(state: State, change: Partial<State> = {}): string {
  const next = { ...state, ...change };
  const params = new URLSearchParams();
  if (next.by !== "liquidity") params.set("by", next.by);
  if (next.holding) params.set("h", next.holding);
  const query = params.toString();
  return query ? `/investments?${query}` : "/investments";
}

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const tone = (cents: number) => (cents < 0 ? "text-negative" : cents > 0 ? "text-positive" : "");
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
  const current = currentYearMonth();
  const [holdings, brokerage, movements, days, goalLabels] = await Promise.all([
    listInvestments(),
    listInvestmentAccounts(),
    listMovements(),
    listDayTotals(),
    listHoldingGoalLabels(),
  ]);
  const active = holdings.filter(isActive).sort((a, b) => b.balance - a.balance);
  const state: State = {
    by: DIMENSIONS.includes(params.by as Dimension) ? (params.by as Dimension) : "liquidity",
    holding: typeof params.h === "string" && holdings.some((h) => h.id === params.h) ? params.h : null,
  };

  const total = active.reduce((s, h) => s + h.balance, 0) + brokerage.reduce((s, a) => s + a.balance, 0);
  const months = Array.from({ length: CHART_MONTHS }, (_, i) => shiftYearMonth(current, -i));
  const bars = growthSeries({ months, movements, days });
  const [now] = monthlyHistory({ months: [current], movements, days });
  const income12 = incomeSince(movements, addMonths(today, -12));
  const liquidity = (h: Investment) => liquidityOf(h, today);
  const slices = allocation([
    ...active.map((h) => ({ label: state.by === "liquidity" ? liquidityBucket(liquidity(h)) : assetClassLabel(h), balance: h.balance })),
    ...brokerage.map((a) => ({ label: state.by === "liquidity" ? "Diária" : "Conta de corretora", balance: a.balance })),
  ]);
  const updatedAt = holdings.reduce<Date | null>((d, h) => (!d || h.updatedAt > d ? h.updatedAt : d), null);
  const selected = holdings.find((h) => h.id === state.holding);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-semibold">Investimentos</h1>
        {updatedAt && <p className="text-xs text-muted-foreground sm:ml-auto">saldos de {formatDateTime(updatedAt)}</p>}
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <section aria-label="Investido" className="card tabular-nums">
            <h2 className="text-[13px] font-medium text-soft">Investido</h2>
            <BigAmount cents={total} />
            <p className="text-[13px] text-muted-foreground">
              em {formatYearMonth(current).split(" ")[0]}:{" "}
              {now && (now.buys || now.sells || now.income || now.growth !== null) ? (
                <>
                  aportes <span className="text-soft">{formatBRL(now.buys - now.sells)}</span> · proventos{" "}
                  <span className="text-soft">{formatBRL(now.income)}</span>
                  {now.growth !== null && (
                    <>
                      {" "}
                      · rendeu <span className={tone(now.growth)}>{signed(now.growth)}</span>
                      {now.growthSince && ` desde ${formatShortDate(now.growthSince)}`}
                    </>
                  )}
                </>
              ) : (
                "sem movimentações"
              )}
            </p>
            {bars.length === 0 ? (
              <p className="mt-3 text-[13px] text-muted-foreground">Nenhum saldo gravado ainda. Ele é gravado a cada sincronização.</p>
            ) : (
              <>
                <div className="mt-3">
                  <GrowthChart bars={bars} />
                </div>
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <li className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-bar" />
                    aportes líquidos
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-positive-strong" />
                    rendimento medido
                  </li>
                  {bars.some((b) => b.rebuilt) && days[0] && (
                    <li className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-sm bg-bar-soft" />
                      antes de {formatShortDate(days[0].date)}, reconstruído pelas compras e vendas
                    </li>
                  )}
                </ul>
              </>
            )}
          </section>

          <section aria-label="Alocação" className="card tabular-nums">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="text-[13px] font-medium text-soft">Alocação</h2>
              <nav aria-label="Dividir por" className="ml-auto inline-flex rounded-lg border border-border bg-sunken p-0.5 text-[12.5px]">
                {DIMENSIONS.map((by) => (
                  <Link
                    key={by}
                    href={hrefFor(state, { by })}
                    scroll={false}
                    aria-current={state.by === by ? "true" : undefined}
                    className={`rounded-md px-2.5 py-0.5 ${state.by === by ? "bg-card text-foreground shadow-sm" : "text-soft hover:text-foreground"}`}
                  >
                    {DIMENSION_LABELS[by]}
                  </Link>
                ))}
              </nav>
            </div>
            {slices.length === 0 ? <p className="text-[13px] text-muted-foreground">Nenhuma aplicação com saldo.</p> : <DistributionBar slices={slices} />}
          </section>

          <section aria-label="Aplicações" className="card tabular-nums">
            <h2 className="flex justify-between text-[13px] font-medium text-soft">
              Aplicações <span>{active.length + brokerage.length}</span>
            </h2>
            <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-xs text-muted-foreground sm:grid-cols-[minmax(0,1fr)_7rem_7rem_7rem]">
              <span>Aplicação</span>
              <span className="text-right max-sm:hidden">Liquidez</span>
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
                    liquidity={liquidity(h)}
                    goal={goalLabels.get(h.id) ?? null}
                    income={income12.get(h.externalId) ?? 0}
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

        <DetailPanel closeHref={hrefFor(state, { holding: null })} hint="Clique numa aplicação para ver rendimento, liquidez, meta e movimentações.">
          {selected && (
            <HoldingDetail
              holding={selected}
              liquidity={liquidity(selected)}
              goal={goalLabels.get(selected.id) ?? null}
              income={income12.get(selected.externalId) ?? 0}
              movements={movements.filter((m) => m.investmentExternalId === selected.externalId)}
            />
          )}
        </DetailPanel>
      </div>
    </div>
  );
}

const ROW = "-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_7rem]";

function HoldingRow({
  holding,
  liquidity,
  goal,
  income,
  href,
  selected,
}: {
  holding: Investment;
  liquidity: string | null;
  goal: string | null;
  income: number;
  href: string;
  selected: boolean;
}) {
  const profit = yieldOf(holding);
  const sub = [institutionLabel(holding) ?? assetClassLabel(holding), goal, income > 0 && `proventos 12m ${formatBRL(income)}`].filter(Boolean).join(" · ");
  return (
    <li className="border-t border-divider first:border-t-0">
      <Link href={href} scroll={false} aria-current={selected ? "true" : undefined} className={`${ROW} ${selected ? "bg-brand-soft" : "hover:bg-sunken"}`}>
        <span className="min-w-0">
          <span className="block truncate font-medium" title={holding.name}>
            {holdingTitle(holding)}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{sub}</span>
        </span>
        <span className="text-right max-sm:hidden">{liquidity ?? <span className="text-muted-foreground">—</span>}</span>
        <span className={`text-right max-sm:hidden ${profit === null ? "text-muted-foreground" : tone(profit)}`}>{profit === null ? "—" : signed(profit)}</span>
        <span className="text-right font-medium">{formatBRL(holding.balance)}</span>
      </Link>
    </li>
  );
}

/** An account treated as an investment; its panel is in Contas. */
function BrokerageRow({ account }: { account: InvestmentAccount }) {
  return (
    <li className="border-t border-divider first:border-t-0">
      <Link href={`/accounts?a=${account.id}`} className={`${ROW} hover:bg-sunken`}>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 font-medium">
            <ColorDot color={account.color} className="size-2" />
            <span className="truncate">{account.name}</span>
          </span>
          <span className="block truncate pl-3.5 text-xs text-muted-foreground">{account.institution} · conta tratada como investimento</span>
        </span>
        <span className="text-right max-sm:hidden">Diária</span>
        <span className="text-right text-muted-foreground max-sm:hidden">—</span>
        <span className="text-right font-medium">{formatBRL(account.balance)}</span>
      </Link>
    </li>
  );
}

const MOVEMENT_LABELS: Record<MovementKind, string> = { buy: "Aplicação", sell: "Resgate", income: "Rendimento", tax: "Imposto" };

async function HoldingDetail({
  holding,
  liquidity,
  goal,
  income,
  movements,
}: {
  holding: Investment;
  liquidity: string | null;
  goal: string | null;
  income: number;
  movements: Movement[];
}) {
  const points = await listHoldingSnapshots(holding.externalId);
  const profit = yieldOf(holding);
  const where = institutionLabel(holding);
  const firstBuy = movements.find((m) => movementKind(m) === "buy");
  const stats: { label: string; value: ReactNode; note?: string }[] = [];
  if (holding.investedAmount) stats.push({ label: "Aplicado", value: formatBRL(holding.investedAmount) });
  if (profit !== null) {
    const note = holding.investedAmount ? pctOf(profit, holding.investedAmount) : undefined;
    stats.push({ label: "Rendimento", value: <span className={tone(profit)}>{signed(profit)}</span>, note });
  }
  if (income > 0) stats.push({ label: "Proventos 12 meses", value: formatBRL(income) });
  stats.push({ label: "Liquidez", value: <LiquidityCell id={holding.id} label={liquidity} override={holding.liquidityOverride} /> });
  if (holding.dueDate) stats.push({ label: "Vence", value: formatIsoDate(holding.dueDate) });
  return (
    <div className="tabular-nums">
      <h2 className="pr-6 text-[17px] font-semibold">{holdingTitle(holding)}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {[assetClassLabel(holding), where, firstBuy && `aplicado em ${formatIsoDate(firstBuy.date)}`].filter(Boolean).join(" · ")}
      </p>
      <BigAmount cents={holding.balance} />
      <p className="text-xs text-muted-foreground">
        líquido de impostos{holding.grossAmount && holding.grossAmount !== holding.balance ? ` · bruto ${formatBRL(holding.grossAmount)}` : ""}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        {stats.map(({ label, value, note }) => (
          <div key={label} className="rounded-lg border border-divider bg-sunken px-2.5 py-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-[13px] font-semibold">{value}</dd>
            {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
          </div>
        ))}
      </dl>

      <PanelSection
        title="Meta"
        aside={
          <Link href="/goals" className="text-xs text-primary hover:underline">
            {goal ? "Abrir em Metas ›" : "Alocar em Metas ›"}
          </Link>
        }
      >
        <p className="text-[13px]">{goal ?? <span className="text-muted-foreground">Sem meta</span>}</p>
      </PanelSection>

      <PanelSection title="Saldo">
        {points.length > 1 ? (
          <>
            <BalanceChart data={points} />
            <p className="text-xs text-muted-foreground">desde a primeira foto ({formatShortDate(points[0]!.date)})</p>
          </>
        ) : (
          <p className="text-[13px] text-muted-foreground">O gráfico aparece depois de duas sincronizações em dias diferentes.</p>
        )}
      </PanelSection>

      <PanelSection title="Movimentações">
        {movements.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma informada pelo banco.</p>
        ) : (
          <ul className="text-[13px]">
            {[...movements].reverse().map((m, i) => (
              <li key={`${m.date}-${i}`} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-2 border-t border-divider py-1.5 first:border-t-0">
                <span className="text-muted-foreground">{formatShortDate(m.date)}</span>
                <span>{MOVEMENT_LABELS[movementKind(m)]}</span>
                <span>{formatBRL(m.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
    </div>
  );
}

const pctOf = (part: number, whole: number) => `${((part / whole) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
