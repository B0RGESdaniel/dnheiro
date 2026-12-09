import Link from "next/link";
import type { ReactNode } from "react";
import { Money } from "@/features/privacy/components/money";
import { CATEGORIZED_SINCE, getBudgetHistory } from "@/features/budget/queries";
import { formatYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { getProjections, PROJECTION_MONTHS } from "../queries";
import { LOW_BALANCE, pick, projectionInsights, slackBudgets, type Insight } from "../rules";
import { CardNote, InsightCard, Insights, Legend } from "./insight-card";
import { BalanceChart, CapacityChart, CommitChart, MonthlyChart, type BalanceLow, type BalanceRow } from "./projection-charts";

const short = (m: YearMonth) => formatYearMonth(m).slice(0, 3);
const monthName = (m: YearMonth) => formatYearMonth(m).split(" ")[0]!;
const pctText = (v: number) => `${Math.round(v)}%`;
const toneOf = (balance: number): BalanceLow["tone"] => (balance < 0 ? "negative" : balance < LOW_BALANCE ? "warning" : "plain");
const TONE_TEXT = { negative: "text-negative", warning: "text-warning", plain: "" } as const;

function Limited({ children }: { children: ReactNode }) {
  return <p className="mt-4 rounded-lg bg-sunken px-3 py-6 text-center text-[13px] text-muted-foreground">{children}</p>;
}

export async function ProjectionsView({ tabs }: { tabs: ReactNode }) {
  const [p, history] = await Promise.all([getProjections(), getBudgetHistory()]);
  const current = p.today.slice(0, 7);
  const next = p.commitments[1]!.month;
  const estimated = p.income !== null && p.variable !== null;
  const insights = projectionInsights({
    months: p.commitments.map((c) => c.month),
    income: p.income,
    points: p.balance.points,
    lows: p.balance.lows,
    totals: estimated
      ? p.months
          .filter((m) => m.month >= current)
          .map((m) => ({ month: m.month, income: m.realized.income + (m.estimated?.income ?? 0), spent: m.realized.spent + m.known + (m.estimated?.spent ?? 0) }))
      : null,
    commitments: p.commitments,
    freed: p.freed,
    capacity: capacityRows(p),
    plan: p.plan && { ...p.plan, over: p.plan.over.map((o) => ({ ...o, name: o.categoryId ? (p.plan!.names.get(o.categoryId) ?? "Categoria") : "Sem categoria" })) },
    slack: slackBudgets(
      history
        .filter((h) => h.month < current && h.month >= shiftYearMonth(current, -3) && h.month >= CATEGORIZED_SINCE)
        .map((h) => ({ categories: [...h.groups.flatMap((g) => g.categories), ...h.ungrouped].map((c) => ({ id: c.id, name: c.name, spent: c.spent, budget: c.budget?.amount ?? null })) })),
    ),
  });
  const basisText = p.basis.length > 0 ? `${short(p.basis[0]!)}–${short(p.basis.at(-1)!)}` : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {tabs}
        <span className="flex-1" />
        <span className="text-xs text-muted-foreground">
          {monthName(current)} e os próximos {PROJECTION_MONTHS} meses · estimativas
        </span>
      </div>
      {!estimated && (
        <p className="rounded-lg bg-sunken px-3 py-2 text-[13px] text-soft">
          Ainda não há meses fechados com renda e gasto para estimar o futuro. Os compromissos conhecidos (recorrentes, parcelas e faturas) aparecem mesmo assim.
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BalanceCard p={p} insights={pick(insights, "balance")} />

        <InsightCard title="Renda e gasto por mês" basis="competência">
          <Insights items={pick(insights, "monthly")} />
          <div className="mt-5">
            <MonthlyChart
              data={p.months.map((m) => ({
                label: short(m.month),
                incomeReal: m.realized.income,
                incomeEst: m.estimated?.income ?? 0,
                spentReal: m.realized.spent,
                spentKnown: m.known,
                spentEst: m.estimated?.spent ?? 0,
                current: m.month === current,
              }))}
            />
          </div>
          <Legend
            items={[
              { name: "realizado", color: "var(--soft)" },
              { name: "compromissos", color: "var(--bar-muted)" },
              { name: "estimado", color: "var(--soft)", dashed: true },
              { name: "renda", color: "var(--positive)" },
            ]}
          />
          <CardNote>Em {monthName(current)}, o que já aconteceu mais a estimativa só do restante do mês.</CardNote>
        </InsightCard>

        <CommitCard p={p} next={next} insights={pick(insights, "commitments")} />
        <PlanCard p={p} insights={pick(insights, "plan")} />
        <GoalsCard p={p} insights={pick(insights, "goals")} />

        <section aria-label="Premissas" className="text-[13px] text-soft lg:col-span-2">
          <h2 className="text-[15px] font-normal text-foreground">Premissas</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>
              Renda estimada:{" "}
              {p.income ? (
                <>
                  média da renda (caixa) de {basisText}, <Money cents={p.income.monthly} />
                  /mês, no dia {p.income.day} (o dia em que a maior entrada costuma cair).
                </>
              ) : (
                "sem histórico de renda."
              )}
            </li>
            <li>
              Gasto variável:{" "}
              {p.variable ? (
                <>
                  média de {basisText} do gasto que não é parcela nem recorrente, <Money cents={p.variable.monthly} />
                  /mês; {pctText((1 - p.variable.debitShare) * 100)} no cartão (entra na fatura do ciclo e sai no vencimento) e {pctText(p.variable.debitShare * 100)} no
                  débito (espalhado pelos dias).
                </>
              ) : (
                "sem histórico."
              )}
            </li>
            <li>Compromissos: recorrentes ativos pela agenda de cada um, parcelas restantes de cada compra, faturas pelos dias de fechamento e vencimento.</li>
            <li>Aportes das metas ativas saem das contas correntes no dia da renda.</li>
            <li>Nada disso vira transação nem entra no orçamento.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}

type P = Awaited<ReturnType<typeof getProjections>>;

function BalanceCard({ p, insights }: { p: P; insights: Insight[] }) {
  const estimated = p.income !== null;
  const lows = p.balance.lows.map((l) => ({ ...l, tone: toneOf(l.balance), label: short(l.month) }));
  const lowest = lows.reduce<(typeof lows)[number] | null>((min, l) => (!min || l.balance < min.balance ? l : min), null);
  const rows: BalanceRow[] = [
    ...p.balance.past.map((b) => ({ date: b.date, label: short(b.date.slice(0, 7)), past: b.balance, scenario: null })),
    ...p.balance.points.map((b, i) => ({ date: b.date, label: short(b.date.slice(0, 7)), past: i === 0 ? b.balance : null, scenario: b.balance })),
  ];
  const ticks = rows.filter((r, i) => i === 0 || r.date.endsWith("-01")).map((r) => r.date);
  return (
    <InsightCard title="Saldo disponível" basis="caixa · cenário estimado" link={{ href: "/accounts", label: "Contas" }} className="lg:col-span-2">
      {!estimated || !lowest ? (
        <Limited>
          Sem renda no histórico, o cenário só teria saídas. Hoje: <Money cents={p.balance.today} /> nas contas correntes.
        </Limited>
      ) : (
        <>
          <div className="mt-3 flex items-baseline gap-2 lg:mt-4">
            <span className={`text-[44px] leading-none font-light tracking-[-0.035em] lg:text-[56px] ${TONE_TEXT[lowest.tone]}`}>
              <Money cents={lowest.balance} />
            </span>
          </div>
          <p className="mt-2 text-[13px] text-soft">
            menor saldo previsto, em {formatYearMonth(lowest.month)} · hoje <Money cents={p.balance.today} /> nas contas correntes
          </p>
          <Insights items={insights} />
          <div className="mt-5">
            <BalanceChart data={rows} lows={lows} ticks={ticks} today={p.today} />
          </div>
          <Legend
            items={[
              { name: "realizado", color: "var(--primary)" },
              { name: "cenário", color: "var(--primary)", dashed: true },
            ]}
          />
          <ul className="mt-4 grid grid-cols-3 gap-x-6 gap-y-2 text-sm sm:grid-cols-4 lg:grid-cols-7">
            {lows.map((l) => (
              <li key={l.month}>
                <p className="text-xs text-muted-foreground">mínimo em {l.label}</p>
                <p className={`font-medium ${TONE_TEXT[l.tone]}`}>
                  <Money cents={l.balance} />
                </p>
              </li>
            ))}
          </ul>
          <CardNote>É um cenário: a renda e o gasto variável são médias, e o dia a dia real vai variar. Leia o mínimo de cada mês, não o valor de um dia.</CardNote>
        </>
      )}
    </InsightCard>
  );
}

function CommitCard({ p, next, insights }: { p: P; next: YearMonth; insights: Insight[] }) {
  const monthly = p.income?.monthly ?? null;
  const share = (total: number) => (monthly ? (total / monthly) * 100 : null);
  const nextRow = p.commitments[1]!;
  const lastRow = p.commitments.at(-1)!;
  return (
    <InsightCard title="Renda comprometida" basis="recorrentes + parcelas" link={{ href: "/recurring", label: "Recorrentes" }}>
      <div className="mt-4 flex flex-wrap items-end gap-x-10 gap-y-4">
        <div>
          <span className="text-[36px] leading-none font-light tracking-[-0.035em]">
            {monthly ? pctText(share(nextRow.total)!) : <Money cents={nextRow.total} />}
          </span>
          <p className="mt-2 text-[13px] text-soft">
            {monthly ? (
              <>
                <Money cents={nextRow.total} /> de <Money cents={monthly} /> estimados em {monthName(next)}
              </>
            ) : (
              <>comprometidos em {monthName(next)}</>
            )}
          </p>
        </div>
        <div>
          <span className="text-[28px] leading-none font-light tracking-[-0.035em]">
            {monthly ? pctText(share(lastRow.total)!) : <Money cents={lastRow.total} />}
          </span>
          <p className="mt-2 text-[13px] text-soft">em {monthName(lastRow.month)}</p>
        </div>
      </div>
      <Insights items={insights} />
      <div className="mt-5">
        <CommitChart data={p.commitments.map((c) => ({ label: short(c.month), recurring: c.recurring, installments: c.installments, share: share(c.total) }))} />
      </div>
      <Legend
        items={[
          { name: "recorrentes", color: "var(--chart-4)" },
          { name: "parcelas", color: "var(--chart-5)" },
        ]}
      />
      {p.freed.length > 0 && (
        <ul className="mt-4 text-sm">
          {p.freed.map((f) => (
            <li key={f.month} className="flex items-center gap-3 py-1.5">
              <span className="w-10 text-xs text-muted-foreground">{short(f.month)}</span>
              <span className="min-w-0 flex-1 truncate">fim de {f.names.join(", ")}</span>
              <span className="font-medium text-positive">
                libera <Money cents={f.amount} />
                /mês
              </span>
            </li>
          ))}
        </ul>
      )}
    </InsightCard>
  );
}

function PlanCard({ p, insights }: { p: P; insights: Insight[] }) {
  const plan = p.plan;
  return (
    <InsightCard title="Planejamento do mês" basis={plan ? `${monthName(plan.month)} · estimado` : "estimado"} link={{ href: "/categories", label: "Categorias" }}>
      {!plan ? (
        <Limited>Sem renda no histórico para comparar com o plano.</Limited>
      ) : (
        <>
          <ul className="mt-4 text-sm">
            <Row label="Renda estimada" value={<span className="text-positive"><Money cents={plan.income} /></span>} />
            <Row
              label="Gasto planejado"
              sub={
                <>
                  orçamentos <Money cents={plan.budgets} />
                  {plan.beyondBudget > 0 && (
                    <>
                      {" "}
                      · compromissos fora do orçado <Money cents={plan.beyondBudget} />
                    </>
                  )}
                </>
              }
              value={<Money cents={plan.planned} />}
            />
            <Row label="Aportes das metas" value={<Money cents={plan.goals} />} />
            <li className="mt-2 flex items-center gap-3 border-t border-divider pt-3">
              <span className="flex-1">{plan.left < 0 ? "Falta no plano" : "Sobra no plano"}</span>
              <span className={`font-medium ${plan.left < 0 ? "text-negative" : "text-positive"}`}>
                <Money cents={Math.abs(plan.left)} />
              </span>
            </li>
          </ul>
          <Insights items={insights} />
          {plan.budgets === 0 && (
            <CardNote>
              Sem orçamentos definidos: o plano conta só os compromissos.{" "}
              <Link href="/categories" className="text-primary hover:underline">
                Defina em Categorias
              </Link>
            </CardNote>
          )}
          {plan.over.length > 0 && (
            <div className="mt-5">
              <p className="text-xs text-muted-foreground">compromissos acima do orçado ou sem orçamento</p>
              <ul className="mt-1 text-sm">
                {plan.over.map((o) => (
                  <li key={o.categoryId ?? "none"} className="flex items-center gap-3 py-1.5">
                    <span className="min-w-0 flex-1 truncate">{o.categoryId ? (plan.names.get(o.categoryId) ?? "Categoria") : "Sem categoria"}</span>
                    <span className="text-xs text-muted-foreground">{o.budget === null ? "sem orçamento" : <>orçado <Money cents={o.budget} /></>}</span>
                    <span className="w-24 text-right font-medium">
                      <Money cents={o.commitments} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </InsightCard>
  );
}

function Row({ label, sub, value }: { label: string; sub?: ReactNode; value: ReactNode }) {
  return (
    <li className="py-1.5">
      <div className="flex items-center gap-3">
        <span className="flex-1">{label}</span>
        <span className="font-medium">{value}</span>
      </div>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </li>
  );
}

/** From the next month: what can be set aside (income − variable − commitments) and what the goals ask. */
function capacityRows(p: P) {
  if (!p.income || !p.variable) return null;
  const { income, variable } = p;
  return p.commitments.slice(1).map((c, i) => ({ month: c.month, capacity: income.monthly - variable.monthly - c.total, need: p.goals[i + 1] ?? 0 }));
}

function GoalsCard({ p, insights }: { p: P; insights: Insight[] }) {
  const months = p.commitments.slice(1);
  const any = p.goals.slice(1).some((a) => a > 0);
  const rows = capacityRows(p)?.map((r) => ({ ...r, label: short(r.month) })) ?? null;
  const first = rows?.[0];
  const gap = first ? first.capacity - first.need : 0;
  return (
    <InsightCard title="Viabilidade das metas" basis="todas as metas ativas juntas" link={{ href: "/goals", label: "Metas" }}>
      {!rows || !first ? (
        <Limited>Sem histórico de renda e gasto para estimar quanto dá para guardar.</Limited>
      ) : !any ? (
        <Limited>Nenhuma meta ativa pede aportes nos próximos meses.</Limited>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-end gap-x-10 gap-y-4">
            <div>
              <span className={`text-[36px] leading-none font-light tracking-[-0.035em] ${first.capacity < 0 ? "text-negative" : ""}`}>
                <Money cents={first.capacity} />
              </span>
              <span className="ml-1.5 text-[15px] text-muted-foreground">/mês</span>
              <p className="mt-2 text-[13px] text-soft">dá para guardar em {monthName(months[0]!.month)}</p>
            </div>
            <div>
              <span className="text-[28px] leading-none font-light tracking-[-0.035em]">
                <Money cents={first.need} />
              </span>
              <span className="ml-1.5 text-[15px] text-muted-foreground">/mês</span>
              <p className="mt-2 text-[13px] text-soft">as metas pedem</p>
            </div>
          </div>
          <p className={`mt-3 text-[13px] ${gap < 0 ? "text-negative" : "text-positive"}`}>
            {gap < 0 ? "Faltam" : "Sobram"} <Money cents={Math.abs(gap)} />
            /mês para o conjunto das metas
          </p>
          <Insights items={insights} />
          <div className="mt-5">
            <CapacityChart data={rows} />
          </div>
          <Legend
            items={[
              { name: "capacidade", color: "var(--primary)" },
              { name: "metas pedem", color: "var(--soft)", dashed: true },
            ]}
          />
          <CardNote>Capacidade = renda estimada − (gasto variável estimado + recorrentes + parcelas). Sem data por meta: isso dependeria de como dividir o dinheiro entre elas.</CardNote>
        </>
      )}
    </InsightCard>
  );
}
