import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { DistributionBar } from "@/features/investments/components/distribution-bar";
import { GrowthChart } from "@/features/investments/components/growth-chart";
import { LiquidityCell } from "@/features/investments/components/liquidity-cell";
import {
  assetClassLabel,
  DIMENSION_LABELS,
  diversification,
  estimatedMonthlyYield,
  growthSeries,
  incomeSince,
  institutionLabel,
  liquidityOf,
  monthlyHistory,
  reservedInHoldings,
  upcomingMaturities,
  type Dimension,
} from "@/features/investments/investments";
import { listDayTotals, listMovements } from "@/features/investments/queries";
import { groupInvestments, rateLabel, shortInvestmentName } from "@/features/net-worth/net-worth";
import { listInvestments } from "@/features/net-worth/queries";
import { AllocationEditor } from "@/features/reserves/components/allocation-editor";
import { getCdi, listInvestmentChoices, listReserveOptions } from "@/features/reserves/queries";
import {
  addMonths,
  currentYearMonth,
  formatDateTime,
  formatIsoDate,
  formatYearMonth,
  shiftYearMonth,
  todayInSaoPaulo,
} from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

/** Months in the growth chart. */
const CHART_MONTHS = 12;
/** Maturities listed. */
const MATURITIES = 5;
const DIMENSIONS = Object.keys(DIMENSION_LABELS) as Dimension[];

export default function InvestmentsPage({ searchParams }: PageProps<"/net-worth">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <InvestmentsView searchParams={searchParams} />
    </Suspense>
  );
}

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const tone = (cents: number) => (cents < 0 ? "text-negative" : cents > 0 ? "text-positive" : "");
const money = (cents: number | null) => (cents === null ? <span className="text-faint">—</span> : formatBRL(cents));

async function InvestmentsView({ searchParams }: Pick<PageProps<"/net-worth">, "searchParams">) {
  await requireSession();
  const { by } = await searchParams;
  const dimension: Dimension = DIMENSIONS.includes(by as Dimension) ? (by as Dimension) : "class";
  const [holdings, movements, days, choices, reserves, cdi] = await Promise.all([
    listInvestments(),
    listMovements(),
    listDayTotals(),
    listInvestmentChoices(),
    listReserveOptions(),
    getCdi(),
  ]);
  const choiceById = new Map(choices.map((c) => [c.id, c]));
  const today = todayInSaoPaulo();

  const current = currentYearMonth();
  const months = Array.from({ length: CHART_MONTHS }, (_, i) => shiftYearMonth(current, -i));
  const bars = growthSeries({ months, movements, days });
  const [now] = monthlyHistory({ months: [current], movements, days });
  const groups = groupInvestments(holdings);
  const total = groups.reduce((s, g) => s + g.total, 0);
  const reserved = reservedInHoldings(choices, new Set(reserves.map((r) => r.id)));
  const estimate = estimatedMonthlyYield(holdings, cdi?.annual ?? null);
  // Measured over the whole month only when there's a balance from before it.
  const measured = now && now.growth !== null && !now.growthSince ? now.growth : null;
  const income12 = incomeSince(movements, addMonths(today, -12));
  const maturities = upcomingMaturities(holdings, today, MATURITIES);
  const firstDay = days[0]?.date ?? null;
  const updatedAt = holdings.reduce<Date | null>((d, i) => (!d || i.updatedAt > d ? i.updatedAt : d), null);

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <PageHeader title="Investimentos" />
        <section aria-label="Resumo" className="space-y-2">
          <p className="text-2xl tabular-nums">{formatBRL(total)}</p>
          <p className="text-sm">
            <span className="font-medium">Investido livre {formatBRL(total - reserved)}</span>
            <span className="text-soft">
              {" "}
              · {formatBRL(reserved)} em{" "}
              <Link href="/planning/reserves" className="underline">
                reservas
              </Link>
            </span>
          </p>
          <p className="text-sm text-soft">
            Rendimento em {formatYearMonth(current)}:{" "}
            {measured !== null ? (
              <span className={tone(measured)}>{signed(measured)}</span>
            ) : (
              <>
                <span title="Taxa contratada × CDI, só renda fixa pós e prefixada">~{formatBRL(estimate)} estimado</span>
                {now?.growth != null && now.growthSince && (
                  <>
                    {" "}
                    · medido <span className={tone(now.growth)}>{signed(now.growth)}</span> desde {formatIsoDate(now.growthSince)}
                  </>
                )}
              </>
            )}
            {now && (
              <>
                {" "}
                · proventos {formatBRL(now.income)}
                {now.buys > 0 && <> · aportes {formatBRL(now.buys)}</>}
                {now.sells > 0 && <> · resgates {formatBRL(now.sells)}</>}
              </>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            Saldos líquidos de impostos da última sincronização{updatedAt && <> ({formatDateTime(updatedAt)})</>}.{" "}
            <Link href="/settings/data" className="underline">
              Sincronizar
            </Link>
          </p>
        </section>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Crescimento</h2>
        {bars.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum saldo gravado ainda. Ele é gravado a cada sincronização.</p>
        ) : (
          <>
            <GrowthChart bars={bars} />
            <ul className="flex flex-wrap gap-x-4 text-xs text-soft">
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-bar" />
                Aportes líquidos
              </li>
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-positive-strong" />
                Rendimento
              </li>
              {bars.some((b) => b.rebuilt) && (
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-bar-soft" />
                  Reconstruído pelas movimentações
                </li>
              )}
            </ul>
            {firstDay && (
              <p className="text-xs text-muted-foreground">
                O rendimento é medido a partir do primeiro saldo gravado ({formatIsoDate(firstDay)}); o que rendeu antes disso
                fica dentro dos aportes. Meses anteriores são o saldo de {formatIsoDate(firstDay)} menos os aportes e resgates
                feitos depois.
              </p>
            )}
          </>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="flex-1 text-lg font-semibold">Distribuição</h2>
          <nav className="flex gap-1 text-sm" aria-label="Dividir por">
            {DIMENSIONS.map((d) => (
              <Link
                key={d}
                href={d === "class" ? "/net-worth" : `/net-worth?by=${d}`}
                className={`rounded px-2 py-0.5 ${d === dimension ? "bg-primary text-primary-foreground" : "text-soft hover:bg-muted"}`}
              >
                {DIMENSION_LABELS[d]}
              </Link>
            ))}
          </nav>
        </div>
        <DistributionBar slices={diversification(holdings, dimension)} />
      </section>

      {maturities.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Próximos vencimentos</h2>
          <ul className="divide-y divide-divider text-sm">
            {maturities.map((inv) => (
              <li key={inv.id} className="flex items-baseline gap-3 py-1.5">
                <span className="w-24 tabular-nums">{formatIsoDate(inv.dueDate)}</span>
                <span className="min-w-0 flex-1 truncate" title={inv.name}>
                  {shortInvestmentName(inv.name)}
                  {rateLabel(inv) && <span className="text-muted-foreground"> · {rateLabel(inv)}</span>}
                </span>
                <span className="text-right tabular-nums">{formatBRL(inv.balance)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Ativos</h2>
        {reserves.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Diga de qual reserva é cada ativo, inteiro ou em parte. Cada depósito numa caixinha vira um CDB separado, sem o
            nome da caixinha; os novos aparecem no Inbox.{" "}
            <Link href="/planning/reserves" className="underline">
              Reservas
            </Link>
          </p>
        )}
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum investimento com saldo.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 font-normal">Ativo</th>
                <th className="py-1 font-normal">Tipo</th>
                <th className="py-1 font-normal">Instituição</th>
                <th className="py-1 font-normal">Taxa</th>
                <th className="py-1 text-right font-normal">Aplicado</th>
                <th className="py-1 text-right font-normal">Bruto</th>
                <th className="py-1 text-right font-normal">Líquido</th>
                <th className="py-1 pl-4 font-normal">Liquidez</th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.label}>
                <tr className="border-b border-border">
                  <th colSpan={6} className="pt-4 pb-1 text-left font-medium">
                    {group.label}
                  </th>
                  <td className="pt-4 pb-1 text-right font-medium tabular-nums">{formatBRL(group.total)}</td>
                  <td />
                </tr>
                {group.items.map((inv) => {
                  const profit = inv.investedAmount ? inv.balance - inv.investedAmount : null;
                  const income = income12.get(inv.externalId) ?? 0;
                  const choice = choiceById.get(inv.id);
                  return [
                    <tr key={inv.id} className={choice && reserves.length > 0 ? "" : "border-b border-divider"}>
                      <td className="max-w-64 py-1.5">
                        <span className="block truncate" title={inv.name}>
                          {shortInvestmentName(inv.name)}
                        </span>
                        {income > 0 && <span className="block text-xs text-muted-foreground">proventos 12m {formatBRL(income)}</span>}
                      </td>
                      <td className="py-1.5">{assetClassLabel(inv)}</td>
                      <td className="max-w-48 truncate py-1.5" title={inv.institution ?? inv.issuer ?? undefined}>
                        {institutionLabel(inv) ?? <span className="text-faint">—</span>}
                      </td>
                      <td className="py-1.5">{rateLabel(inv) ?? <span className="text-faint">—</span>}</td>
                      <td className="py-1.5 text-right tabular-nums">{money(inv.investedAmount)}</td>
                      <td className="py-1.5 text-right tabular-nums">{money(inv.grossAmount)}</td>
                      <td className="py-1.5 text-right tabular-nums">
                        {formatBRL(inv.balance)}
                        {profit !== null && (
                          <span className={`block text-xs ${tone(profit)}`} title="Saldo líquido menos o valor aplicado">
                            {signed(profit)}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pl-4">
                        <LiquidityCell id={inv.id} label={liquidityOf(inv, today)} override={inv.liquidityOverride} />
                      </td>
                    </tr>,
                    choice && reserves.length > 0 && (
                      <tr key={`${inv.id}-allocation`} className="border-b border-divider">
                        <td colSpan={8} className="pb-1.5">
                          <AllocationEditor investment={choice} reserves={reserves} />
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            ))}
          </table>
        )}
      </section>
    </div>
  );
}
