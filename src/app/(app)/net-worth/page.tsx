import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getPlanMonth, getUpcoming, type FundInMonth } from "@/features/budget/plan-queries";
import { FundDialog } from "@/features/funds/components/fund-dialog";
import { HoldingFundSelect } from "@/features/funds/components/holding-fund-select";
import { fundEarnings, type FundEarnings } from "@/features/funds/funds";
import { listFundOptions } from "@/features/funds/queries";
import { DistributionBar } from "@/features/investments/components/distribution-bar";
import { GrowthChart } from "@/features/investments/components/growth-chart";
import { LiquidityCell } from "@/features/investments/components/liquidity-cell";
import {
  DIMENSION_LABELS,
  diversification,
  growthSeries,
  incomeSince,
  institutionLabel,
  liquidityOf,
  monthlyHistory,
  type Dimension,
} from "@/features/investments/investments";
import { listDayTotals, listMovements } from "@/features/investments/queries";
import { groupInvestments, netWorthOf, rateLabel, shortInvestmentName } from "@/features/net-worth/net-worth";
import { currentNetWorthParts, listInvestments } from "@/features/net-worth/queries";
import { addMonths, currentYearMonth, formatDateTime, formatIsoDate, formatYearMonth, shiftYearMonth, todayInSaoPaulo } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

/** Months in the growth chart. */
const CHART_MONTHS = 12;
const DIMENSIONS = Object.keys(DIMENSION_LABELS) as Dimension[];

export default function NetWorthPage({ searchParams }: PageProps<"/net-worth">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <NetWorthView searchParams={searchParams} />
    </Suspense>
  );
}

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const tone = (cents: number) => (cents < 0 ? "text-negative" : cents > 0 ? "text-positive" : "");
const dash = <span className="text-faint">—</span>;

async function NetWorthView({ searchParams }: Pick<PageProps<"/net-worth">, "searchParams">) {
  await requireSession();
  const { by } = await searchParams;
  const dimension: Dimension = DIMENSIONS.includes(by as Dimension) ? (by as Dimension) : "class";
  const current = currentYearMonth();
  const today = todayInSaoPaulo();
  const [parts, holdings, movements, days, plan, fundOptions, upcoming] = await Promise.all([
    currentNetWorthParts(),
    listInvestments(),
    listMovements(),
    listDayTotals(),
    getPlanMonth(current),
    listFundOptions(),
    getUpcoming(),
  ]);
  const arrival = upcoming.projection.plan.arrival;

  const months = Array.from({ length: CHART_MONTHS }, (_, i) => shiftYearMonth(current, -i));
  const bars = growthSeries({ months, movements, days });
  const [now] = monthlyHistory({ months: [current], movements, days });
  const income12 = incomeSince(movements, addMonths(today, -12));
  const earnings = fundEarnings(holdings, income12);
  const holdingCount = new Map<string, number>();
  for (const h of holdings) if (h.fundId && h.balance > 0) holdingCount.set(h.fundId, (holdingCount.get(h.fundId) ?? 0) + 1);
  const withTarget = plan.funds.filter((f) => f.targetAmount !== null).reduce((s, f) => s + f.balance, 0);
  const withoutTarget = plan.funds.filter((f) => f.targetAmount === null).reduce((s, f) => s + f.balance, 0);
  const income12Total = [...income12.values()].reduce((s, v) => s + v, 0);
  const groups = groupInvestments(holdings);
  const updatedAt = holdings.reduce<Date | null>((d, i) => (!d || i.updatedAt > d ? i.updatedAt : d), null);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-semibold">Patrimônio</h1>
        <p className="ml-auto text-xs text-muted-foreground">
          saldos da última sincronização{updatedAt && ` · ${formatDateTime(updatedAt)}`} ·{" "}
          <Link href="/settings/data" className="hover:text-primary">
            Sincronizar
          </Link>
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Patrimônio">
          <Big cents={netWorthOf(parts)} />
          <p className="text-[13px] text-muted-foreground">o que você tem menos o que deve nos cartões</p>
          <Parts
            items={[
              ["Contas", formatBRL(parts.cash)],
              ["Investimentos", formatBRL(parts.investments)],
              ["Cartões", <span key="debt" className="text-negative">{formatBRL(-parts.cardDebt)}</span>],
            ]}
          />
        </Card>
        <Card title="Investido">
          <Big cents={parts.investments} />
          <p className="text-[13px] text-muted-foreground">
            em {formatYearMonth(current).split(" ")[0]}:{" "}
            {now ? (
              <>
                aportes {formatBRL(now.buys - now.sells)} · proventos {formatBRL(now.income)}
                {now.growth !== null && (
                  <>
                    {" "}
                    · rendeu <span className={tone(now.growth)}>{signed(now.growth)}</span>
                    {now.growthSince && ` desde ${formatIsoDate(now.growthSince).slice(0, 5)}`}
                  </>
                )}
              </>
            ) : (
              "sem movimentações"
            )}
          </p>
          <Parts
            items={[
              ["Em fundos com alvo", formatBRL(withTarget)],
              ["Sem alvo", formatBRL(withoutTarget)],
              ["Proventos 12m", formatBRL(income12Total)],
            ]}
          />
        </Card>
      </div>

      <Card title="Evolução dos investimentos" aside={<span className="text-xs text-muted-foreground">{CHART_MONTHS} meses</span>}>
        {bars.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhum saldo gravado ainda. Ele é gravado a cada sincronização.</p>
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
                  antes de {formatIsoDate(days[0].date).slice(0, 5)}, reconstruído pelas compras e vendas
                </li>
              )}
            </ul>
          </>
        )}
      </Card>

      <section id="fundos" aria-label="Fundos" className="card scroll-mt-4">
        <h2 className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-medium text-soft">
          <span className="flex-1">Fundos</span>
          <Link href="/planning#guardar" className="text-xs font-normal text-primary hover:underline">
            R$/mês no Orçamento ›
          </Link>
          <FundDialog
            trigger={
              <button type="button" className="btn-secondary py-1 text-xs font-normal text-foreground">
                + Novo fundo
              </button>
            }
          />
        </h2>
        {plan.funds.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhum fundo.</p>
        ) : (
          <ul className="mt-2 divide-y divide-divider">
            {plan.funds.map((f, i) => (
              <FundRow
                key={f.id}
                fund={f}
                position={i + 1}
                arrival={arrival.get(f.id) ?? null}
                earnings={earnings.get(f.id) ?? null}
                holdings={holdingCount.get(f.id) ?? 0}
              />
            ))}
          </ul>
        )}
      </section>

      <Card
        title="Ativos"
        aside={
          <nav className="inline-flex rounded-lg border border-border p-0.5 text-xs font-normal" aria-label="Dividir por">
            {DIMENSIONS.map((d) => (
              <Link
                key={d}
                href={d === "class" ? "/net-worth" : `/net-worth?by=${d}`}
                aria-current={d === dimension ? "true" : undefined}
                className="rounded-md px-2 py-0.5 text-muted-foreground aria-[current=true]:bg-brand-soft aria-[current=true]:text-primary"
              >
                {DIMENSION_LABELS[d]}
              </Link>
            ))}
          </nav>
        }
      >
        {groups.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhum investimento com saldo.</p>
        ) : (
          <>
            <div className="mt-3">
              <DistributionBar slices={diversification(holdings, dimension)} />
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5 font-normal">Ativo</th>
                    <th className="px-2 py-1.5 font-normal">Taxa</th>
                    <th className="px-2 py-1.5 text-right font-normal">Aplicado</th>
                    <th className="px-2 py-1.5 text-right font-normal">Líquido</th>
                    <th className="px-2 py-1.5 font-normal">Liquidez</th>
                    <th className="px-2 py-1.5 font-normal">Vence</th>
                    <th className="px-2 py-1.5 text-right font-normal">Fundo</th>
                  </tr>
                </thead>
                {groups.map((group) => (
                  <tbody key={group.label}>
                    <tr className="bg-sunken text-xs font-medium text-soft">
                      <td colSpan={6} className="px-2 py-1.5">
                        {group.label}
                      </td>
                      <td className="px-2 py-1.5 text-right">{formatBRL(group.total)}</td>
                    </tr>
                    {group.items.map((inv) => {
                      const profit = inv.investedAmount ? inv.balance - inv.investedAmount : null;
                      const income = income12.get(inv.externalId) ?? 0;
                      const where = institutionLabel(inv);
                      return (
                        <tr key={inv.id} className="border-t border-divider">
                          <td className="max-w-64 px-2 py-2">
                            <span className="block truncate" title={inv.name}>
                              {shortInvestmentName(inv.name)}
                            </span>
                            {(where || income > 0) && (
                              <span className="block text-xs text-muted-foreground">
                                {[where, income > 0 && `proventos 12m ${formatBRL(income)}`].filter(Boolean).join(" · ")}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">{rateLabel(inv) ?? dash}</td>
                          <td className="px-2 py-2 text-right whitespace-nowrap">{inv.investedAmount === null ? dash : formatBRL(inv.investedAmount)}</td>
                          <td className="px-2 py-2 text-right whitespace-nowrap">
                            {formatBRL(inv.balance)}
                            {profit !== null && (
                              <span className={`block text-xs ${tone(profit)}`} title="Saldo líquido menos o valor aplicado">
                                {signed(profit)}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <LiquidityCell id={inv.id} label={liquidityOf(inv, today)} override={inv.liquidityOverride} />
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">{inv.dueDate ? formatIsoDate(inv.dueDate) : dash}</td>
                          <td className="px-2 py-2 text-right">
                            <HoldingFundSelect holdingId={inv.id} fundId={inv.fundId} funds={fundOptions} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="card">
      <h2 className="flex items-center justify-between gap-3 text-[13px] font-medium text-soft">
        {title}
        {aside}
      </h2>
      {children}
    </section>
  );
}

/** "R$ 3.802,07" with the cents smaller. */
function Big({ cents }: { cents: number }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  return (
    <p className={`mt-2.5 mb-1 text-[34px] leading-tight font-medium tracking-tight tabular-nums ${cents < 0 ? "text-negative" : ""}`}>
      {text.slice(0, comma)}
      <span className="text-xl font-normal text-muted-foreground">{text.slice(comma)}</span>
    </p>
  );
}

function Parts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="mt-3.5 grid grid-cols-3 gap-2 border-t border-divider pt-3 text-xs text-muted-foreground tabular-nums">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="mt-0.5 text-sm font-medium text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const deadline = (ym: string) => {
  const [name] = formatYearMonth(ym).split(" ");
  return `${name!.slice(0, 3)}/${ym.slice(2, 4)}`;
};

function FundRow({
  fund,
  position,
  arrival,
  earnings,
  holdings,
}: {
  fund: FundInMonth;
  /** Place in line for what each month can set aside. */
  position: number;
  /** When it gets to its target with the spending target (null: not within 5 years, or no target). */
  arrival: string | null;
  earnings: FundEarnings | null;
  holdings: number;
}) {
  const pct = fund.targetAmount ? Math.min(100, (fund.balance / fund.targetAmount) * 100) : null;
  const goal =
    fund.targetAmount === null
      ? "sem alvo"
      : `${Math.round(pct ?? 0)}% de ${formatBRL(fund.targetAmount)}${fund.targetMonth ? ` até ${deadline(fund.targetMonth)}` : " · sem prazo"}`;
  const monthly =
    fund.monthly.status === "reached"
      ? "alvo atingido"
      : `${position}º na fila${fund.targetAmount === null ? "" : arrival ? ` · chega ${deadline(arrival)}` : " · não chega em 5 anos"}`;

  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1.5 py-3 md:grid-cols-[minmax(9rem,1fr)_2fr_auto]">
      <span className="flex min-w-0 items-center gap-2 font-medium">
        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: fund.color }} />
        <span className="truncate">{fund.name}</span>
      </span>
      <span className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:row-start-auto">
        {pct !== null && (
          <span aria-hidden className="mb-1.5 block h-1.5 overflow-hidden rounded-full bg-bar-soft">
            <span className="block h-full rounded-full" style={{ width: `${Math.max(pct, 1.5)}%`, backgroundColor: fund.color }} />
          </span>
        )}
        <span className="block text-xs text-muted-foreground tabular-nums">
          {goal} · {monthly}
          {earnings && (
            <>
              {" · "}
              {earnings.earned !== null ? (
                <>
                  rendeu <span className={tone(earnings.earned)}>{signed(earnings.earned)}</span>
                </>
              ) : (
                `proventos 12m ${formatBRL(earnings.income)}`
              )}
            </>
          )}
        </span>
      </span>
      <span className="text-right text-xs text-muted-foreground tabular-nums">
        <b className="block text-sm font-medium text-foreground">{formatBRL(fund.balance)}</b>
        {holdings} {holdings === 1 ? "ativo" : "ativos"} ·{" "}
        <FundDialog
          fund={fund}
          trigger={
            <button type="button" className="text-primary hover:underline">
              Editar
            </button>
          }
        />
      </span>
    </li>
  );
}
