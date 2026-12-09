import Form from "next/form";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CATEGORIZED_SINCE, listBudgetCategories, listCategoryGroups } from "@/features/budget/queries";
import { Money } from "@/features/privacy/components/money";
import { addDays, formatYearMonth, monthRange, type YearMonth } from "@/lib/dates";
import {
  UNCATEGORIZED,
  UNGROUPED,
  delta,
  groupDrivers,
  monthsOf,
  resultSeries,
  savingsRate,
  summarize,
  type Delta,
  type HistoryComparison,
  type HistoryPreset,
  type HistoryWindow,
  type MonthFacts,
} from "../history";
import { getHistory, getSpendingDetail } from "../queries";
import { compositionInsights, pick, resultInsights, savingsInsights, spendingInsights, type Insight } from "../rules";
import { CompositionChart, GroupChart, IncomeChart, RateChart, ResultChart } from "./history-charts";
import { COMPOSITION, type ChartSeries } from "./series";
import { CardNote, InsightCard, Insights, Legend } from "./insight-card";
import { Segmented } from "@/components/segmented";

export type HistoryState = {
  preset: HistoryPreset | "custom";
  window: HistoryWindow | null;
  /** The comparison asked for, when its window has data; null otherwise. */
  comparison: { kind: HistoryComparison; window: HistoryWindow } | null;
  /** Which comparisons have data, to offer only those. */
  available: Record<HistoryComparison, boolean>;
};

const PRESET_LABELS: Record<HistoryPreset | "custom", string> = { "3m": "3M", "6m": "6M", "12m": "12M", ytd: "Ano", custom: "Personalizado" };
const GROUP_COLORS = ["var(--chart-4)", "var(--chart-8)", "var(--chart-6)", "var(--chart-5)", "var(--chart-7)"];
const DRIVERS = 3;

const short = (m: YearMonth) => formatYearMonth(m).slice(0, 3);
const lastDay = (m: YearMonth) => addDays(monthRange(m).end, -1);

/** "jun" and, when the window spans years, "jan/27" at each January. */
function labeler(window: HistoryWindow) {
  const crosses = window.from.slice(0, 4) !== window.to.slice(0, 4);
  return (m: YearMonth) => (crosses && m.endsWith("-01") ? `${short(m)}/${m.slice(2, 4)}` : short(m));
}

/** The period's links keep the other choice; a custom range keeps its months. */
function hrefOf(state: HistoryState, change: { p?: HistoryPreset | "custom"; cmp?: HistoryComparison }) {
  const p = change.p ?? state.preset;
  const cmp = change.cmp ?? state.comparison?.kind ?? "prev";
  const params = new URLSearchParams({ p });
  if (p === "custom" && state.window) {
    params.set("from", state.window.from);
    params.set("to", state.window.to);
  }
  if (cmp !== "prev") params.set("cmp", cmp);
  return `/insights?${params}`;
}

function Controls({ state, current, tabs }: { state: HistoryState; current: YearMonth; tabs: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tabs}
      <Segmented
        label="Período"
        items={(["3m", "6m", "12m", "ytd", "custom"] as const).map((p) => ({ key: p, label: PRESET_LABELS[p], href: hrefOf(state, { p }), selected: state.preset === p }))}
      />
      {state.preset === "custom" && (
        <Form action="/insights" scroll={false} className="flex items-center gap-1.5 text-xs">
          <input type="hidden" name="p" value="custom" />
          {state.comparison?.kind === "yoy" && <input type="hidden" name="cmp" value="yoy" />}
          <input name="from" type="month" required aria-label="De" pattern="\d{4}-\d{2}" placeholder="AAAA-MM" title="Mês no formato AAAA-MM" defaultValue={state.window?.from} max={current} className="input w-36 py-1 text-xs" />
          <span className="text-muted-foreground">até</span>
          <input name="to" type="month" required aria-label="Até" pattern="\d{4}-\d{2}" placeholder="AAAA-MM" title="Mês no formato AAAA-MM" defaultValue={state.window?.to} max={current} className="input w-36 py-1 text-xs" />
          <Button type="submit" variant="outline" size="sm">
            Aplicar
          </Button>
        </Form>
      )}
      <span className="flex-1" />
      <Segmented
        label="Comparar com"
        items={[
          { key: "prev", label: "Período anterior", href: state.available.prev ? hrefOf(state, { cmp: "prev" }) : null, selected: state.comparison?.kind === "prev", off: "Sem dados para comparar" },
          { key: "yoy", label: "Ano anterior", href: state.available.yoy ? hrefOf(state, { cmp: "yoy" }) : null, selected: state.comparison?.kind === "yoy", off: "Sem dados para comparar" },
        ]}
      />
    </div>
  );
}

/** Better is green, worse is red: up is better for income and result, down is better for spending. */
const toneOf = (amount: number, goodWhen: "up" | "down") => (amount === 0 ? "" : amount > 0 === (goodWhen === "up") ? "text-positive" : "text-negative");

/** "R$ 1.400 a mais (4,8%) que nos 6 meses anteriores": the change with its amount, never a bare percent. */
function Change({
  change,
  against,
  goodWhen,
  more = "a mais",
  less = "a menos",
}: {
  change: Delta;
  against: string;
  goodWhen: "up" | "down";
  more?: string;
  less?: string;
}) {
  if (change.amount === 0) return <>igual {against}</>;
  return (
    <>
      <span className={toneOf(change.amount, goodWhen)}>
        <Money cents={Math.abs(change.amount)} /> {change.amount > 0 ? more : less}
        {change.pct !== null && <> ({pctText(Math.abs(change.pct))})</>}
      </span>{" "}
      que {against}
    </>
  );
}

const pctText = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export async function HistoryView({ state, current, tabs }: { state: HistoryState; current: YearMonth; tabs: ReactNode }) {
  if (!state.window) {
    return (
      <div className="space-y-6">
        <Controls state={state} current={current} tabs={tabs} />
        <p className="text-sm text-muted-foreground">Nenhum mês fechado neste período ainda.</p>
      </div>
    );
  }
  const window = state.window;
  const comparison = state.comparison?.window ?? null;
  // Category insights compare two categorized windows: one grouped query over both, cached.
  const categorizedBefore = !!comparison && comparison.from >= CATEGORIZED_SINCE;
  const [{ facts, before }, groups, categories, detail] = await Promise.all([
    getHistory(window, comparison),
    listCategoryGroups(),
    listBudgetCategories(),
    categorizedBefore ? getSpendingDetail(comparison.from, window.to) : Promise.resolve([]),
  ]);
  const now = summarize(facts);
  const prev = before ? summarize(before) : null;
  const label = labeler(window);
  const months = monthsOf(window).length;
  // Read after "que" or "igual": "nos 6 meses anteriores".
  const against = !state.comparison
    ? ""
    : state.comparison.kind === "yoy"
      ? `no mesmo período de ${state.comparison.window.from.slice(0, 4)}`
      : months === 1
        ? "no mês anterior"
        : `nos ${months} meses anteriores`;
  const range = { from: monthRange(window.from).start, to: lastDay(window.to) };

  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  // Chart keys stay short and safe as CSS variable names; `id` is the group (or bucket) behind each.
  const stacks = [
    ...groups.map((g, i) => ({ key: `g${i}`, id: g.id, name: g.name, color: GROUP_COLORS[i % GROUP_COLORS.length]! })),
    { key: "ungrouped", id: UNGROUPED, name: "Sem grupo", color: "var(--chart-2)" },
    { key: "uncategorized", id: UNCATEGORIZED, name: "Sem categoria", color: "var(--bar-muted)" },
  ].filter((s) => (now.byGroup.get(s.id) ?? 0) !== 0);
  const series: ChartSeries[] = stacks.map(({ key, name, color }) => ({ key, name, color }));
  const groupRows = facts.map((f) => ({ label: label(f.month), ...Object.fromEntries(stacks.map((s) => [s.key, f.byGroup.get(s.id) ?? 0])) }));

  const drivers = prev && categorizedBefore ? groupDrivers(now.byGroup, prev.byGroup, DRIVERS) : [];
  const driverName = (key: string) => (key === UNGROUPED ? "Sem grupo" : (groupName.get(key) ?? "Grupo"));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const insights: Insight[] = [
    ...resultInsights(now, prev),
    ...(comparison && categorizedBefore
      ? spendingInsights({
          months: monthsOf(window),
          before: monthsOf(comparison),
          detail,
          categoryName: (id) => categoryName.get(id) ?? "Categoria",
          excluded: new Set(categories.filter((c) => c.excluded).map((c) => c.id)),
        })
      : []),
    ...compositionInsights({ months, now: { ...now.composition, income: now.income }, before: prev?.composition ?? null }),
    ...savingsInsights({ months, result: now.result, invested: now.invested }),
  ];

  return (
    <div className="space-y-6">
      <Controls state={state} current={current} tabs={tabs} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ResultCard facts={facts} label={label} result={now.result} prevResult={prev?.result ?? null} against={against} href={`/transactions?${new URLSearchParams(range)}`} insights={pick(insights, "result")} />

        <InsightCard title="Gasto" basis="competência" link={{ href: "/categories", label: "Categorias" }}>
          <Figure cents={now.spent} />
          <p className="mt-2 text-caption text-soft">
            média <Money cents={Math.round(now.spent / months)} />
            /mês
            {prev && (
              <>
                {" · "}
                <Change change={delta(now.spent, prev.spent)} against={against} goodWhen="down" />
              </>
            )}
          </p>
          <Insights items={pick(insights, "spending")} />
          <div className="mt-5">
            <GroupChart data={groupRows} series={series} />
          </div>
          <Legend items={series.map((s) => ({ name: s.name, color: s.color }))} />
          {window.from < CATEGORIZED_SINCE && <CardNote>Antes de {formatYearMonth(CATEGORIZED_SINCE)} o gasto não tem categoria: aparece como “Sem categoria”.</CardNote>}
          {drivers.length > 0 && (
            <div className="mt-5">
              <p className="text-xs text-muted-foreground">o que mais mudou</p>
              <ul className="mt-1 text-sm">
                {drivers.map((d) => (
                  <li key={d.key} className="flex items-center gap-3 py-1.5">
                    <span className="min-w-0 flex-1 truncate">{driverName(d.key)}</span>
                    <span className={`font-medium ${toneOf(d.change.amount, "down")}`}>
                      <Money cents={Math.abs(d.change.amount)} /> {d.change.amount > 0 ? "a mais" : "a menos"}
                    </span>
                    <span className="w-14 text-right text-xs text-muted-foreground">{d.change.pct === null ? "novo" : pctText(Math.abs(d.change.pct))}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </InsightCard>

        <InsightCard title="Renda" basis="caixa" link={{ href: `/transactions?${new URLSearchParams({ ...range, kind: "income" })}`, label: "Transações" }}>
          <Figure cents={now.income} className={now.income > 0 ? "text-positive" : "text-muted-foreground"} />
          <p className="mt-2 text-caption text-soft">
            média <Money cents={Math.round(now.income / months)} />
            /mês
            {prev && (
              <>
                {" · "}
                <Change change={delta(now.income, prev.income)} against={against} goodWhen="up" />
              </>
            )}
          </p>
          <div className="mt-5">
            <IncomeChart
              data={facts.map((f, i) => ({
                label: label(f.month),
                income: f.income,
                before: before?.[i]?.income ?? null,
                beforeLabel: before?.[i] ? formatYearMonth(before[i]!.month) : null,
              }))}
            />
          </div>
          {before && <Legend items={[{ name: "este período", color: "var(--positive)" }, { name: "comparado", color: "var(--bar-muted)" }]} />}
        </InsightCard>

        <InsightCard title="Taxa de poupança" basis="resultado ÷ renda" link={{ href: "/investments", label: "Investimentos" }}>
          <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
            <div>
              <span className="t-figure">{now.savingsRate === null ? "—" : pctText(now.savingsRate)}</span>
              <p className="mt-2 text-caption text-soft">
                {now.savingsRate === null ? (
                  "sem renda no período"
                ) : (
                  <>
                    <Money cents={now.result} /> de <Money cents={now.income} />
                  </>
                )}
                {prev?.savingsRate != null && <> · antes {pctText(prev.savingsRate)}</>}
              </p>
            </div>
            <div>
              <span className="t-figure-sm">
                <Money cents={now.invested} />
              </span>
              <p className="mt-2 text-caption text-soft">aplicado de fato (compras − resgates)</p>
            </div>
          </div>
          <div className="mt-5">
            <RateChart data={facts.map((f) => ({ label: label(f.month), rate: savingsRate(f.income - f.spent, f.income) }))} period={now.savingsRate} />
          </div>
          <Insights items={pick(insights, "savings")} />
          <CardNote>A taxa do período é o resultado acumulado dividido pela renda acumulada (a linha tracejada), não a média dos meses. O aplicado não conta como gasto.</CardNote>
        </InsightCard>

        <InsightCard title="Composição do gasto" basis="competência" link={{ href: "/recurring", label: "Recorrentes" }}>
          <ul className="mt-3 text-sm">
            {COMPOSITION.map((s) => {
              const v = now.composition[s.key as keyof typeof now.composition];
              return (
                <li key={s.key} className="flex items-center gap-3 py-1.5">
                  <span aria-hidden className="h-2 w-3 rounded-[2px]" style={{ background: s.color }} />
                  <span className="flex-1">{s.name}</span>
                  <span className="font-medium">
                    <Money cents={v} />
                  </span>
                  <span className="w-12 text-right text-xs text-muted-foreground">{now.spent > 0 ? `${Math.round((v / now.spent) * 100)}%` : ""}</span>
                </li>
              );
            })}
          </ul>
          <Insights items={pick(insights, "composition")} />
          <div className="mt-4">
            <CompositionChart data={facts.map((f) => ({ label: label(f.month), ...f.composition }))} />
          </div>
          <CardNote>Cada gasto entra em uma só fatia: parcela, senão recorrente, senão demais.</CardNote>
        </InsightCard>
      </div>
    </div>
  );
}

function Figure({ cents, className }: { cents: number; className?: string }) {
  return (
    <span className={`mt-4 block t-figure ${className ?? ""}`}>
      <Money cents={cents} />
    </span>
  );
}

/** The period's cumulative result as the main figure; the months as bars under it. */
function ResultCard({
  facts,
  label,
  result,
  prevResult,
  against,
  href,
  insights,
}: {
  facts: MonthFacts[];
  label: (m: YearMonth) => string;
  result: number;
  prevResult: number | null;
  against: string;
  href: string;
  insights: Insight[];
}) {
  const short = result < 0;
  return (
    <InsightCard title="Resultado" basis="renda (caixa) − gasto (competência)" link={{ href, label: "Transações" }} className="lg:col-span-2">
      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 lg:mt-4">
        <span className={`t-hero ${short ? "text-negative" : ""}`}>
          <Money cents={Math.abs(result)} />
        </span>
        <span className="text-xl text-muted-foreground">{short ? "faltaram" : "sobraram"}</span>
      </div>
      {prevResult !== null && (
        <p className="mt-2 text-caption text-soft">
          <Change change={delta(result, prevResult)} against={against} goodWhen="up" more="melhor" less="pior" /> (<Money cents={prevResult} />)
        </p>
      )}
      <Insights items={insights} />
      <div className="mt-5">
        <ResultChart data={resultSeries(facts).map((p) => ({ ...p, label: label(p.month) }))} />
      </div>
      <Legend
        items={[
          { name: "sobrou", color: "var(--positive)" },
          { name: "faltou", color: "var(--negative)" },
          { name: "acumulado", color: "var(--soft)", dashed: true },
        ]}
      />
      <CardNote>O salário cai no começo do mês seguinte, então um mês pode parecer melhor ou pior só por isso. O acumulado é a leitura confiável.</CardNote>
    </InsightCard>
  );
}
