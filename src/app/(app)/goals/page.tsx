import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { DetailPanel, LoadingWithPanel, PanelFigure, PanelNote, PanelProp, PanelProps, PanelSection, PanelTop } from "@/components/detail-panel";
import { GoalChart } from "@/features/goals/components/goal-chart";
import {
  GoalMenu,
  GoalProp,
  NewHoldingChoice,
  ReactivateToggle,
  RemoveAllocation,
  SpendingActions,
} from "@/features/goals/components/goal-controls";
import { chartSeries } from "@/features/goals/goals";
import {
  getGoalsOverview,
  listGoalOptions,
  listNewHoldings,
  type GoalView,
  type GoalsOverview,
  type NewHolding,
} from "@/features/goals/queries";
import { formatShortDate, formatYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import { shortInvestmentName } from "@/features/net-worth/net-worth";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";
import { maskMoney } from "@/features/privacy/privacy";

export default function GoalsPage({ searchParams }: PageProps<"/goals">) {
  return (
    <Suspense fallback={<LoadingWithPanel />}>
      <GoalsView searchParams={searchParams} />
    </Suspense>
  );
}

type View = "month" | "all";
type Selection = { kind: "goal"; id: string } | { kind: "holding"; id: string } | null;

function hrefFor(view: View, selection: Selection = null): string {
  const params = new URLSearchParams();
  if (view === "all") params.set("view", "all");
  if (selection) params.set(selection.kind === "goal" ? "g" : "h", selection.id);
  const query = params.toString();
  return query ? `/goals?${query}` : "/goals";
}

const monthName = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;
/** "jun/2028". */
const monthYear = (ym: YearMonth) => `${monthName(ym).slice(0, 3)}/${ym.slice(0, 4)}`;
/** "nov/26". */
const shortMonth = (ym: YearMonth) => `${monthName(ym).slice(0, 3)}/${ym.slice(2, 4)}`;
const percent = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const pct = (part: number, whole: number) => `${percent(part, whole).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function GoalsView({ searchParams }: Pick<PageProps<"/goals">, "searchParams">) {
  await requireSession();
  const { view: viewParam, g, h } = await searchParams;
  const view: View = viewParam === "all" ? "all" : "month";
  const [overview, newHoldings, goalOptions] = await Promise.all([getGoalsOverview(), listNewHoldings(), listGoalOptions()]);
  const selection: Selection =
    typeof g === "string" && overview.goals.some((goal) => goal.id === g)
      ? { kind: "goal", id: g }
      : typeof h === "string" && newHoldings.some((holding) => holding.id === h)
        ? { kind: "holding", id: h }
        : null;
  const selectedGoal = selection?.kind === "goal" ? overview.goals.find((goal) => goal.id === selection.id) : undefined;
  const byState = (state: GoalView["state"]) => overview.goals.filter((goal) => goal.state === state);
  const active = byState("active");
  const ready = byState("ready");
  const archived = byState("archived");
  const row = (goal: GoalView) => <GoalRow key={goal.id} goal={goal} view={view} selection={selection} />;

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4">
        <div className="grid min-w-0 grid-cols-1 gap-8">
          <Summary overview={overview} view={view} selection={selection} />
          <section aria-label="Metas" className="flat tabular-nums">
            {newHoldings.length > 0 && <NewHoldingsNotice holdings={newHoldings} view={view} />}
            <ListHead title="Ativas" note={active.length > 0 ? <><Money cents={overview.totals.saved} /> de <Money cents={overview.totals.target} /></> : undefined} first />
            {active.length === 0 ? <Empty>Nenhuma. Crie uma meta e aloque aplicações nela.</Empty> : <ul>{active.map(row)}</ul>}
            <ListHead title="Prontas para gastar" />
            {ready.length === 0 ? <Empty>Nenhuma. Uma meta fica pronta quando o guardado chega ao valor dela.</Empty> : <ul>{ready.map(row)}</ul>}
            {archived.length > 0 ? (
              <details>
                <summary className="mt-6 mb-1.5 flex cursor-pointer items-baseline gap-2 t-section">
                  Arquivadas <span className="text-muted-foreground tabular-nums">{archived.length}</span>
                </summary>
                <ul>{archived.map(row)}</ul>
              </details>
            ) : (
              <ListHead title="Arquivadas" note="0" />
            )}
          </section>
        </div>
        <DetailPanel title={selection?.kind === "goal" ? "Meta" : "Aplicação nova"} actions={selectedGoal && <GoalMenu goal={selectedGoal} archived={selectedGoal.state === "archived"} saved={selectedGoal.saved} canComplete={selectedGoal.state === "active" && selectedGoal.saved > 0} />} closeHref={hrefFor(view)} hint="Clique numa meta para ver o caminho até o valor, as aplicações e os gastos pagos por ela.">
          {selection &&
            (selection.kind === "goal" ? (
              <GoalDetail goal={overview.goals.find((goal) => goal.id === selection.id)!} month={overview.month} />
            ) : (
              <HoldingDetail holding={newHoldings.find((holding) => holding.id === selection.id)!} goals={goalOptions} />
            ))}
        </DetailPanel>
      </div>
    </div>
  );
}

/** "R$ 1.589,41" with the cents smaller. */
function Big({ cents, size = "hero" }: { cents: number; size?: "hero" | "small" }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  return (
    <p className={`mt-3.5 mb-1 ${size === "hero" ? "t-figure" : "t-figure-sm"}`}>
      <span className="privacy:hidden">
        {text.slice(0, comma)}
        <span className={`${size === "hero" ? "text-[24px]" : "text-lg"} text-muted-foreground`}>{text.slice(comma)}</span>
      </span>
      <span className="hidden privacy:inline">{maskMoney(cents, "brl")}</span>
    </p>
  );
}

function Bar({ value, total, color = "var(--positive)" }: { value: number; total: number; color?: string }) {
  return (
    <div aria-hidden className="mt-2.5 mb-1.5 h-1.5 overflow-hidden rounded-full bg-bar-soft">
      <span className="block h-full rounded-full" style={{ width: `${Math.min(100, percent(value, total))}%`, backgroundColor: color }} />
    </div>
  );
}

/** Este mês: saved × what the active goals ask. Desde o início: total saved × what's missing. */
function Summary({ overview, view, selection }: { overview: GoalsOverview; view: View; selection: Selection }) {
  const { totals, month } = overview;
  const active = overview.goals.filter((g) => g.state === "active");
  const tab = (to: View, label: string) => (
    <Link
      href={hrefFor(to, selection)}
      scroll={false}
      aria-current={view === to ? "true" : undefined}
      className={`rounded-md px-2.5 py-0.5 ${view === to ? "bg-card text-foreground shadow-sm" : "text-soft hover:text-foreground"}`}
    >
      {label}
    </Link>
  );
  return (
    <section aria-label="Resumo" className="card tabular-nums">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="t-section">{view === "month" ? `Metas em ${monthName(month)}` : "Metas ativas, desde o início"}</h2>
        <nav aria-label="Período" className="ml-auto inline-flex rounded-lg border border-border bg-sunken p-0.5 text-[12.5px]">
          {tab("month", "Este mês")}
          {tab("all", "Desde o início")}
        </nav>
      </div>
      <div className="grid gap-5 md:grid-cols-[1.3fr_1fr]">
        {view === "month" ? (
          <>
            <div>
              <h3 className="t-section">Guardado este mês</h3>
              <Big cents={totals.savedThisMonth} />
              <Bar value={totals.savedThisMonth} total={totals.askedThisMonth} />
              <p className="t-caption text-soft">
                de <span className="text-foreground"><Money cents={totals.askedThisMonth} /></span> pedidos pelas metas ativas
              </p>
            </div>
            <div className="md:border-l md:border-border md:pl-5 max-md:border-t max-md:border-border max-md:pt-4">
              <h3 className="t-section">Falta este mês</h3>
              <Big cents={totals.missingThisMonth} size="small" />
            </div>
          </>
        ) : (
          <>
            <div>
              <h3 className="t-section">Guardado</h3>
              <Big cents={totals.saved} />
              <Bar value={totals.saved} total={totals.target} />
              <p className="t-caption text-soft">
                de <span className="text-foreground"><Money cents={totals.target} /></span> em {count(active.length, "meta", "metas")} · {pct(totals.saved, totals.target)}
              </p>
            </div>
            <div className="md:border-l md:border-border md:pl-5 max-md:border-t max-md:border-border max-md:pt-4">
              <h3 className="t-section">Falta</h3>
              <Big cents={totals.missing} size="small" />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function ListHead({ title, note, first }: { title: string; note?: ReactNode; first?: boolean }) {
  return (
    <h3 className={`${first ? "mt-0" : "mt-6"} mb-1.5 flex items-baseline gap-2 t-section`}>
      {title}
      {note !== undefined && <span className="ml-auto t-caption text-muted-foreground">{note}</span>}
    </h3>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-1.5 text-[13px] text-muted-foreground">{children}</p>;
}

function NewHoldingsNotice({ holdings, view }: { holdings: NewHolding[]; view: View }) {
  const [first] = holdings;
  return (
    <Link
      href={hrefFor(view, { kind: "holding", id: first!.id })}
      scroll={false}
      className="mb-4 flex items-center gap-2.5 rounded-lg border border-dashed border-primary/45 bg-brand-soft/50 px-3 py-2.5 text-[13px] hover:bg-brand-soft"
    >
      <ColorDot color="var(--primary)" className="size-2" />
      <span className="min-w-0 truncate">
        <b className="font-medium">{count(holdings.length, "aplicação nova sem meta", "aplicações novas sem meta")}</b>
        {holdings.length === 1 && (
          <>
            {" "}
            · {shortInvestmentName(first!.name)} <Money cents={first!.balance} />
          </>
        )}
      </span>
      <span className="ml-auto shrink-0 text-xs text-primary">escolher ›</span>
    </Link>
  );
}

function GoalRow({ goal, view, selection }: { goal: GoalView; view: View; selection: Selection }) {
  const selected = selection?.kind === "goal" && selection.id === goal.id;
  const solid = Math.min(100, percent(goal.available, goal.targetAmount));
  const hatched = Math.min(100 - solid, percent(goal.toWithdraw, goal.targetAmount));
  return (
    <li className="border-t border-divider first:border-t-0">
      <Link
        href={hrefFor(view, selected ? null : { kind: "goal", id: goal.id })}
        scroll={false}
        aria-current={selected ? "true" : undefined}
        className={`-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_12rem] ${selected ? "bg-brand-soft" : "hover:bg-sunken"}`}
      >
        <span className="flex min-w-0 items-center gap-1.5 font-medium">
          <ColorDot color={goal.color} className="size-2" />
          <span className="truncate">{goal.name}</span>
        </span>
        {/* Name, bar, saved / target; on the phone the bar goes under them. */}
        <span aria-hidden className="flex h-[5px] overflow-hidden rounded-full bg-bar-soft max-sm:order-last max-sm:col-span-2">
          <span className="h-full" style={{ width: `${Math.max(goal.saved > 0 ? 1.5 : 0, solid)}%`, backgroundColor: goal.color }} />
          {hatched > 0 && (
            <span className="h-full" style={{ width: `${hatched}%`, background: `repeating-linear-gradient(45deg, ${goal.color} 0 3px, transparent 3px 6px)` }} />
          )}
        </span>
        <span className="text-right whitespace-nowrap">
          <Money cents={goal.saved} /> <span className="text-muted-foreground">/ <Money cents={goal.targetAmount} /></span>
        </span>
      </Link>
    </li>
  );
}

function holdingSubtitle(a: { firstBuy: IsoDate | null; investedAmount: number | null }) {
  const bought = a.firstBuy && `aplicado ${formatShortDate(a.firstBuy)}/${a.firstBuy.slice(0, 4)}`;
  return (
    <>
      {bought}
      {bought && a.investedAmount ? " · " : null}
      {a.investedAmount ? <Money cents={a.investedAmount} /> : null}
    </>
  );
}

function GoalDetail({ goal, month }: { goal: GoalView; month: YearMonth }) {
  const end = goal.progressMode === "monthly" ? goal.pace.arrival : goal.targetMonth;
  const series = chartSeries(goal.history, month, goal.state === "active" ? end : null, goal.targetAmount).map((p) => ({ ...p, label: shortMonth(p.month) }));
  const missing = goal.targetAmount - goal.saved;
  return (
    <div className="tabular-nums">
      <PanelTop
        name={goal.name}
        dot={goal.color}
        label="Guardado"
        figure={<PanelFigure cents={goal.saved} />}
        note={
          goal.state === "ready" ? (
            <span className="text-primary">pronta para gastar</span>
          ) : goal.state === "archived" ? (
            "arquivada"
          ) : missing > 0 ? (
            <>
              faltam <Money cents={missing} />
            </>
          ) : null
        }
      />

      {goal.toWithdraw > 0 && (
        <p className="mt-4 rounded-lg border border-warning/35 bg-warning-soft/70 p-3 text-[13px]">
          Resgate <b className="font-medium"><Money cents={goal.toWithdraw} /></b> das aplicações para cobrir o que a meta pagou (disponível <Money cents={goal.available} />). Zera
          sozinho quando o Pluggy mostrar o resgate; se não mostrar, use &ldquo;Já resgatei&rdquo; no gasto.
        </p>
      )}

      <PanelSection>
        <GoalChart data={series} target={goal.targetAmount} color={goal.color} />
        <PanelNote>
          {goal.state === "ready" ? (
            "Chegou ao valor: pode gastar. Atribua os gastos à meta no painel da transação."
          ) : goal.state === "active" ? (
            <>
              {goal.progressMode === "monthly" ? (
                goal.pace.arrival ? (
                  <>Nesse ritmo, chega em {monthYear(goal.pace.arrival)}.</>
                ) : (
                  "Sem aporte mensal definido."
                )
              ) : goal.pace.monthsLeft === 0 ? (
                <>
                  A data alvo passou: faltam <Money cents={goal.pace.ask} />.
                </>
              ) : (
                <>
                  Para chegar em {goal.targetMonth && monthYear(goal.targetMonth)}, guarde <Money cents={goal.pace.ask} /> por mês.
                </>
              )}{" "}
              Este mês: <Money cents={Math.max(0, goal.savedThisMonth)} />.
            </>
          ) : null}
        </PanelNote>
      </PanelSection>

      <PanelSection>
        <PanelProps>
          <PanelProp label="Valor">
            <GoalProp goal={goal}>
              <Money cents={goal.targetAmount} />
            </GoalProp>
          </PanelProp>
          <PanelProp label="Modo">
            <GoalProp goal={goal}>{goal.progressMode === "monthly" ? "Por aporte mensal" : "Por data alvo"}</GoalProp>
          </PanelProp>
          {goal.progressMode === "monthly" ? (
            <PanelProp label="Aporte">
              <GoalProp goal={goal} muted={!goal.monthlyAmount}>
                {goal.monthlyAmount ? (
                  <>
                    <Money cents={goal.monthlyAmount} /> por mês
                  </>
                ) : (
                  "Nenhum"
                )}
              </GoalProp>
            </PanelProp>
          ) : (
            <PanelProp label="Data alvo">
              <GoalProp goal={goal} muted={!goal.targetMonth}>
                {goal.targetMonth ? monthYear(goal.targetMonth) : "Nenhuma"}
              </GoalProp>
            </PanelProp>
          )}
          <PanelProp label="Se cair abaixo">
            <ReactivateToggle goalId={goal.id} value={goal.reactivateOnDip} />
          </PanelProp>
        </PanelProps>
      </PanelSection>

      <PanelSection title="Aplicações" count={goal.allocations.length}>
        {goal.allocations.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma. Aloque pela propriedade Meta da aplicação, em Investimentos.</p>
        ) : (
          <ul className="text-[13px]">
            {goal.allocations.map((a) => (
              <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1.5">
                <span className="min-w-0">
                  <span className="block truncate" title={a.name}>
                    {shortInvestmentName(a.name)}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {a.amount === null ? "inteira" : "parte"}
                    {(a.firstBuy || a.investedAmount) && " · "}
                    {holdingSubtitle(a)}
                  </span>
                </span>
                <span className="flex flex-col items-end">
                  <Money cents={a.value} />
                  <RemoveAllocation id={a.id} holding={shortInvestmentName(a.name)} goal={goal.name} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>

      {goal.spending.length > 0 && (
        <PanelSection title="Pago pela meta" count={goal.spending.length}>
          <ul className="text-[13px]">
            {goal.spending.map((s) => (
              <li key={s.transactionId} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 py-1.5">
                <span className="text-muted-foreground">{formatShortDate(s.date)}</span>
                <span className="truncate font-mono text-xs" title={s.description}>
                  {s.description}
                </span>
                <span>
                  <Money cents={-s.amount} format="amount" />
                </span>
                <span />
                <span className="col-span-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  {s.toWithdraw === null ? "tirado de uma parte" : s.toWithdraw > 0 ? <span className="text-warning"><Money cents={s.toWithdraw} /> a resgatar</span> : "resgatado"}
                  <SpendingActions transactionId={s.transactionId} description={s.description} goal={goal.name} pending={s.toWithdraw} />
                </span>
              </li>
            ))}
          </ul>
        </PanelSection>
      )}
    </div>
  );
}

function HoldingDetail({ holding, goals }: { holding: NewHolding; goals: Awaited<ReturnType<typeof listGoalOptions>> }) {
  return (
    <div className="tabular-nums">
      <PanelTop
        name={shortInvestmentName(holding.name)}
        label="Saldo"
        figure={<PanelFigure cents={holding.balance} />}
        note={`chegou em ${formatShortDate(todayInSaoPaulo(holding.firstSeen))}`}
      />
      <PanelSection title="De qual meta é?">
        <NewHoldingChoice investmentId={holding.id} balance={holding.balance} goals={goals} />
        <p className="mt-2 text-xs text-muted-foreground">Aplicações que chegam no sync aparecem aqui até você escolher. &ldquo;Deixar sem meta&rdquo; não pergunta de novo.</p>
      </PanelSection>
    </div>
  );
}
