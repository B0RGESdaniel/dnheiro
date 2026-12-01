import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { getPlanMonth, type FundInMonth } from "@/features/budget/plan-queries";
import { FundDialog } from "@/features/funds/components/fund-dialog";
import { HoldingFundSelect } from "@/features/funds/components/holding-fund-select";
import { fundEarnings, type FundEarnings } from "@/features/funds/funds";
import { listFundOptions, type FundOption } from "@/features/funds/queries";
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
/** How the holdings are split: by motivo (the default) or by one of the portfolio's dimensions. */
type Split = "fund" | Dimension;
const SPLITS: Split[] = ["fund", ...(Object.keys(DIMENSION_LABELS) as Dimension[])];
const SPLIT_LABELS: Record<Split, string> = { fund: "Motivo", ...DIMENSION_LABELS };

export default function NetWorthPage({ searchParams }: PageProps<"/net-worth">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <NetWorthView searchParams={searchParams} />
    </Suspense>
  );
}

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const tone = (cents: number) => (cents < 0 ? "text-negative" : cents > 0 ? "text-positive" : "");
const dash = <span className="text-muted-foreground">—</span>;

async function NetWorthView({ searchParams }: Pick<PageProps<"/net-worth">, "searchParams">) {
  await requireSession();
  const { by } = await searchParams;
  const split: Split = SPLITS.includes(by as Split) ? (by as Split) : "fund";
  const current = currentYearMonth();
  const today = todayInSaoPaulo();
  const [parts, holdings, movements, days, plan, fundOptions] = await Promise.all([
    currentNetWorthParts(),
    listInvestments(),
    listMovements(),
    listDayTotals(),
    getPlanMonth(current),
    listFundOptions(),
  ]);

  const months = Array.from({ length: CHART_MONTHS }, (_, i) => shiftYearMonth(current, -i));
  const bars = growthSeries({ months, movements, days });
  const [now, ...before] = monthlyHistory({ months: [current, shiftYearMonth(current, -1), shiftYearMonth(current, -2)], movements, days });
  const income12 = incomeSince(movements, addMonths(today, -12));
  const earnings = fundEarnings(holdings, income12);
  const deposits3 = [now, ...before].reduce((s, m) => s + (m ? m.buys - m.sells : 0), 0);
  const active = holdings.filter((h) => h.balance > 0 && h.status !== "TOTAL_WITHDRAWAL").sort((a, b) => b.balance - a.balance);
  const income12Total = [...income12.values()].reduce((s, v) => s + v, 0);
  const groups = groupInvestments(holdings);
  const unassigned = active.filter((h) => h.fundId === null);
  const slices =
    split === "fund"
      ? plan.funds
          .filter((f) => f.balance > 0)
          .map((f) => ({ label: f.name, total: f.balance, count: 0, color: f.color, share: parts.investments > 0 ? f.balance / parts.investments : 0 }))
          .sort((a, b) => b.total - a.total)
      : diversification(holdings, split);
  const row = (inv: (typeof holdings)[number]) => (
    <HoldingRow key={inv.id} inv={inv} income={income12.get(inv.externalId) ?? 0} liquidity={liquidityOf(inv, today)} funds={fundOptions} />
  );
  const updatedAt = holdings.reduce<Date | null>((d, i) => (!d || i.updatedAt > d ? i.updatedAt : d), null);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-semibold">Patrimônio</h1>
        <p className="text-xs text-muted-foreground sm:ml-auto">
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
              ["Aportes 3 meses", formatBRL(deposits3)],
              ["Aplicações", String(active.length)],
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

      <Card
        title="Aplicações"
        aside={
          <span className="flex flex-wrap items-center gap-2 max-sm:w-full">
            <nav className="inline-flex rounded-lg border border-border p-0.5 text-xs font-normal max-sm:w-full" aria-label="Dividir por">
              {SPLITS.map((d) => (
                <Link
                  key={d}
                  href={d === "fund" ? "/net-worth" : `/net-worth?by=${d}`}
                  aria-current={d === split ? "true" : undefined}
                  className="rounded-md px-2 py-0.5 text-muted-foreground aria-[current=true]:bg-brand-soft aria-[current=true]:text-primary max-sm:flex-1 max-sm:py-2 max-sm:text-center"
                >
                  {SPLIT_LABELS[d]}
                </Link>
              ))}
            </nav>
            <FundDialog
              trigger={
                <button type="button" className="btn-secondary py-1 text-xs font-normal text-foreground max-sm:py-2">
                  + Novo motivo
                </button>
              }
            />
          </span>
        }
      >
        {active.length === 0 && plan.funds.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhuma aplicação com saldo.</p>
        ) : (
          <>
            {slices.length > 0 && (
              <div className="mt-3">
                <DistributionBar slices={slices} />
              </div>
            )}
            {split === "fund" ? (
              <div className="mt-2 divide-y divide-divider">
                {plan.funds.map((f) => (
                  <FundGroup key={f.id} fund={f} earnings={earnings.get(f.id) ?? null}>
                    {active.filter((h) => h.fundId === f.id).map(row)}
                  </FundGroup>
                ))}
                {unassigned.length > 0 && (
                  <section aria-label="Sem motivo" className="py-4">
                    <h3 className="text-[15px] font-semibold">Sem motivo</h3>
                    <HoldingTable>{unassigned.map(row)}</HoldingTable>
                  </section>
                )}
              </div>
            ) : (
              <HoldingTable grouped>
                {groups.map((group) => (
                  <tbody key={group.label}>
                    <tr className="bg-sunken text-xs font-medium text-soft max-sm:flex max-sm:justify-between">
                      <td colSpan={6} className="px-2 py-1.5">
                        {group.label}
                      </td>
                      <td className="px-2 py-1.5 text-right">{formatBRL(group.total)}</td>
                    </tr>
                    {group.items.map(row)}
                  </tbody>
                ))}
              </HoldingTable>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="card">
      <h2 className="flex flex-wrap items-center justify-between gap-3 text-[13px] font-medium text-soft">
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

const PILL = { warning: "bg-warning-soft text-warning", positive: "bg-positive-soft text-positive", none: "bg-sunken text-muted-foreground" } as const;

function Pill({ tone: t, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return <span className={`rounded-full px-2 text-[11.5px] ${PILL[t]}`}>{children}</span>;
}

/** A motivo with its progress and its holdings. */
function FundGroup({ fund, earnings, children }: { fund: FundInMonth; earnings: FundEarnings | null; children: ReactNode[] }) {
  const { targetAmount: target, targetMonth, monthly, arrival } = fund;
  const pct = target ? Math.min(100, (fund.balance / target) * 100) : null;
  const pace =
    monthly.status === "reached" ? (
      <Pill tone="positive">meta atingida</Pill>
    ) : target === null ? null : arrival === null ? (
      <Pill tone="none">nada aplicado nos últimos 12 meses</Pill>
    ) : (
      <Pill tone={targetMonth === null ? "none" : arrival > targetMonth ? "warning" : "positive"}>no seu ritmo de aportes chega {deadline(arrival)}</Pill>
    );

  return (
    <section aria-label={fund.name} className="py-4">
      <div className="flex items-center gap-2.5">
        <ColorDot color={fund.color} className="size-2.5" />
        <h3 className="truncate text-[15px] font-semibold">{fund.name}</h3>
        <FundDialog
          fund={fund}
          trigger={
            <button type="button" className="-my-1 px-1 py-1 text-xs text-primary hover:underline max-sm:-my-2.5 max-sm:py-2.5">
              Editar
            </button>
          }
        />
        <span className="ml-auto text-[15px] font-medium tabular-nums">{formatBRL(fund.balance)}</span>
      </div>
      {pct !== null && (
        <span aria-hidden className="mt-2.5 block h-2 overflow-hidden rounded-full bg-bar-soft">
          <span className="block h-full rounded-full" style={{ width: `${Math.max(pct, 1.5)}%`, backgroundColor: fund.color }} />
        </span>
      )}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums">
        {target === null ? (
          <span>sem meta</span>
        ) : (
          <span>
            <b className="font-medium text-foreground">{Math.floor(pct ?? 0)}%</b> de {formatBRL(target)}
            {targetMonth ? ` até ${deadline(targetMonth)}` : " · sem prazo"}
          </span>
        )}
        {monthly.amount > 0 && (
          <span>
            {monthly.status === "overdue" ? "prazo passou, faltam " : "faltam "}
            <b className="font-medium text-foreground">
              {formatBRL(monthly.amount)}
              {monthly.status === "overdue" ? "" : "/mês"}
            </b>
          </span>
        )}
        {pace}
        {earnings && (earnings.earned !== null ? earnings.earned !== 0 : earnings.income > 0) && (
          <span>
            {earnings.earned !== null ? (
              <>
                rendeu <span className={tone(earnings.earned)}>{signed(earnings.earned)}</span>
              </>
            ) : (
              <>
                proventos 12m <b className="font-medium text-foreground">{formatBRL(earnings.income)}</b>
              </>
            )}
          </span>
        )}
        {fund.isDefault && <span>aplicação nova cai aqui até você escolher outro motivo</span>}
      </p>
      {children.length > 0 ? (
        <HoldingTable>{children}</HoldingTable>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Nenhuma aplicação. Escolha este motivo no seletor de uma aplicação.</p>
      )}
    </section>
  );
}

/**
 * The holdings' table: rows as children, or `tbody` groups when `grouped`. Below `sm` each row
 * stacks (name and net value, then rate · liquidity · due date, then the motivo) instead of
 * scrolling sideways.
 */
function HoldingTable({ grouped = false, children }: { grouped?: boolean; children: ReactNode }) {
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-sm tabular-nums max-sm:block max-sm:[&_tbody]:block">
        <thead className="text-left text-xs text-muted-foreground max-sm:hidden">
          <tr>
            <th className="px-2 py-1.5 font-normal">Aplicação</th>
            <th className="px-2 py-1.5 font-normal">Taxa</th>
            <th className="px-2 py-1.5 text-right font-normal">Aplicado</th>
            <th className="px-2 py-1.5 text-right font-normal">Líquido</th>
            <th className="px-2 py-1.5 font-normal">Liquidez</th>
            <th className="px-2 py-1.5 font-normal">Vence</th>
            <th className="px-2 py-1.5 text-right font-normal">Motivo</th>
          </tr>
        </thead>
        {grouped ? children : <tbody>{children}</tbody>}
      </table>
    </div>
  );
}

type Holding = Awaited<ReturnType<typeof listInvestments>>[number];

function HoldingRow({ inv, income, liquidity, funds }: { inv: Holding; income: number; liquidity: string | null; funds: FundOption[] }) {
  const profit = inv.investedAmount ? inv.balance - inv.investedAmount : null;
  const where = institutionLabel(inv);
  const rate = rateLabel(inv);
  return (
    <tr className="border-t border-divider max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-1.5 max-sm:py-2.5 max-sm:text-xs max-sm:text-muted-foreground">
      <td className="max-w-64 px-2 py-2 max-sm:order-1 max-sm:w-[calc(100%-8.375rem)] max-sm:max-w-none max-sm:p-0 max-sm:text-sm max-sm:text-foreground">
        <span className="block truncate" title={inv.name}>
          {shortInvestmentName(inv.name)}
        </span>
        {(where || income > 0) && (
          <span className="block text-xs text-muted-foreground">{[where, income > 0 && `proventos 12m ${formatBRL(income)}`].filter(Boolean).join(" · ")}</span>
        )}
      </td>
      <td className={`px-2 py-2 whitespace-nowrap max-sm:order-3 max-sm:p-0 ${rate ? "" : "max-sm:hidden"}`}>{rate ?? dash}</td>
      <td className="px-2 py-2 text-right whitespace-nowrap max-sm:hidden">{inv.investedAmount === null ? dash : formatBRL(inv.investedAmount)}</td>
      <td className="px-2 py-2 text-right whitespace-nowrap max-sm:order-2 max-sm:w-32 max-sm:p-0 max-sm:text-sm max-sm:text-foreground">
        {formatBRL(inv.balance)}
        {profit !== null && (
          <span className={`block text-xs ${tone(profit)}`} title="Saldo líquido menos o valor aplicado">
            {signed(profit)}
          </span>
        )}
      </td>
      <td className={`px-2 py-2 max-sm:order-4 max-sm:p-0 ${rate ? "max-sm:before:content-['·_']" : ""}`}>
        <LiquidityCell id={inv.id} label={liquidity} override={inv.liquidityOverride} />
      </td>
      <td className={`px-2 py-2 whitespace-nowrap max-sm:order-5 max-sm:p-0 max-sm:before:content-['·_vence_'] ${inv.dueDate ? "" : "max-sm:hidden"}`}>
        {inv.dueDate ? formatIsoDate(inv.dueDate) : dash}
      </td>
      <td className="px-2 py-2 text-right max-sm:order-6 max-sm:mt-2 max-sm:w-full max-sm:p-0 max-sm:text-left">
        <HoldingFundSelect holdingId={inv.id} fundId={inv.fundId} funds={funds} />
      </td>
    </tr>
  );
}
