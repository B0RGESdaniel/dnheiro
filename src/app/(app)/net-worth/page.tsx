import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { listHoldingGoalLabels } from "@/features/goals/queries";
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
/** How the holdings are split: one of the portfolio's dimensions, class by default. */
const SPLITS = Object.keys(DIMENSION_LABELS) as Dimension[];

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
  const split: Dimension = SPLITS.includes(by as Dimension) ? (by as Dimension) : "class";
  const current = currentYearMonth();
  const today = todayInSaoPaulo();
  const [parts, holdings, movements, days, goalLabels] = await Promise.all([
    currentNetWorthParts(),
    listInvestments(),
    listMovements(),
    listDayTotals(),
    listHoldingGoalLabels(),
  ]);

  const months = Array.from({ length: CHART_MONTHS }, (_, i) => shiftYearMonth(current, -i));
  const bars = growthSeries({ months, movements, days });
  const [now, ...before] = monthlyHistory({ months: [current, shiftYearMonth(current, -1), shiftYearMonth(current, -2)], movements, days });
  const income12 = incomeSince(movements, addMonths(today, -12));
  const deposits3 = [now, ...before].reduce((s, m) => s + (m ? m.buys - m.sells : 0), 0);
  const active = holdings.filter((h) => h.balance > 0 && h.status !== "TOTAL_WITHDRAWAL").sort((a, b) => b.balance - a.balance);
  const income12Total = [...income12.values()].reduce((s, v) => s + v, 0);
  const groups = groupInvestments(holdings);
  const slices = diversification(holdings, split);
  const row = (inv: (typeof holdings)[number]) => (
    <HoldingRow key={inv.id} inv={inv} income={income12.get(inv.externalId) ?? 0} liquidity={liquidityOf(inv, today)} goal={goalLabels.get(inv.id) ?? null} />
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
                  href={d === "class" ? "/net-worth" : `/net-worth?by=${d}`}
                  aria-current={d === split ? "true" : undefined}
                  className="rounded-md px-2 py-0.5 text-muted-foreground aria-[current=true]:bg-brand-soft aria-[current=true]:text-primary max-sm:flex-1 max-sm:py-2 max-sm:text-center"
                >
                  {DIMENSION_LABELS[d]}
                </Link>
              ))}
            </nav>
          </span>
        }
      >
        {active.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhuma aplicação com saldo.</p>
        ) : (
          <>
            {slices.length > 0 && (
              <div className="mt-3">
                <DistributionBar slices={slices} />
              </div>
            )}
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

/**
 * The holdings' table: rows as children, or `tbody` groups when `grouped`. Below `sm` each row
 * stacks (name and net value, then rate · liquidity · due date, then the goal) instead of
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
            <th className="px-2 py-1.5 text-right font-normal">Meta</th>
          </tr>
        </thead>
        {grouped ? children : <tbody>{children}</tbody>}
      </table>
    </div>
  );
}

type Holding = Awaited<ReturnType<typeof listInvestments>>[number];

function HoldingRow({ inv, income, liquidity, goal }: { inv: Holding; income: number; liquidity: string | null; goal: string | null }) {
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
        {goal ? (
          <Link href="/goals" className="text-xs text-muted-foreground hover:text-primary">
            {goal}
          </Link>
        ) : (
          dash
        )}
      </td>
    </tr>
  );
}
