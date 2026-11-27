import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MonthNav } from "@/components/page-header";
import { BUDGET_GROUPS, MODELS, type BudgetGroup, type BudgetValue, type GroupPlan, type SpendingGroup } from "@/features/budget/budget";
import {
  AddCap,
  CapInput,
  IncomeInput,
  ModelButtons,
  MonthBadge,
  PrioritySelect,
  RemoveCap,
  ReserveLineInput,
  ShareInput,
  UseSuggestion,
} from "@/features/budget/components/budget-editor";
import type { CapStatus } from "@/features/budget/progress";
import { getBudgetMonth, type BudgetCap, type BudgetMonth } from "@/features/budget/queries";
import { salaryReference } from "@/features/forecast/queries";
import { toAssignTitle } from "@/features/month/components/budget-overview";
import { KIND_LABELS, RECURRING_KINDS } from "@/features/recurring/schema";
import { SalaryExtrasEditor } from "@/features/salary-extras/components/salary-extras-editor";
import { getSalaryExtrasYear } from "@/features/salary-extras/queries";
import { currentYearMonth, formatYearMonth, isValidYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function BudgetPage({ searchParams }: PageProps<"/planning">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <BudgetView searchParams={searchParams} />
    </Suspense>
  );
}

const GROUP_LABELS: Record<BudgetGroup, { label: string; hint: string }> = {
  fixed: { label: "Fixos", hint: "Todos os recorrentes, de qualquer categoria" },
  reserves: { label: "Reservas", hint: "Emergência e reservas com meta" },
  invest: { label: "Investir", hint: "Longo prazo" },
  essential: { label: "Essenciais", hint: "Mercado, refeições, combustível, casa, saúde" },
  lifestyle: { label: "Estilo de vida", hint: "Uber, lanches, saídas, compras, hobbies" },
};

const SHORT_LABELS = Object.fromEntries(BUDGET_GROUPS.map((g) => [g, GROUP_LABELS[g].label])) as Record<BudgetGroup, string>;

const KIND_PLURAL: Record<string, string> = { bill: "Contas", subscription: "Assinaturas", membership: "Mensalidades", other: "Outros" };

const REMAINING_TONE: Record<CapStatus, string> = {
  over: "text-negative",
  "will-exceed": "text-warning",
  near: "text-warning",
  ok: "text-positive",
};

function href(month: YearMonth, scope: "default" | "month"): string {
  const params = new URLSearchParams({ m: month });
  if (scope === "month") params.set("scope", "month");
  return `/planning?${params}`;
}

const pctOf = (cents: number, income: number) => (income > 0 ? `${Math.round((cents / income) * 100)}%` : "—");
const pctText = (bp: number) => `${(bp / 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

type Badge = (
  value: BudgetValue | null | undefined,
  defaultText: (amount: number) => string,
  reset: Parameters<typeof MonthBadge>[0]["reset"],
) => ReactNode;

async function BudgetView({ searchParams }: Pick<PageProps<"/planning">, "searchParams">) {
  await requireSession();
  const { m, scope: rawScope } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const scope = rawScope === "month" ? "month" : "default";
  const target = scope === "month" ? month : null;
  const year = Number(month.slice(0, 4));
  const [budget, extras, salaryEstimate] = await Promise.all([getBudgetMonth(month), getSalaryExtrasYear(year), salaryReference()]);
  const { plan } = budget;
  const income = plan.income;
  const label = formatYearMonth(month);
  const shareOfGroup = (group: BudgetGroup) => budget.shares.get(group)?.amount ?? null;

  /** The month's badge for a value it adjusts. */
  const badge: Badge = (value, defaultText, reset) =>
    value?.source === "month" ? (
      <MonthBadge
        month={month}
        monthLabel={label}
        defaultText={value.defaultAmount === null ? null : defaultText(value.defaultAmount)}
        reset={reset}
      />
    ) : null;

  return (
    <div className="space-y-10">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <MonthNav prev={href(shiftYearMonth(month, -1), scope)} next={href(shiftYearMonth(month, 1), scope)} className="sm:min-w-60">
            Orçamento · <span className="capitalize">{label}</span>
          </MonthNav>
          <nav aria-label="Onde salvar" className="ml-auto flex gap-1">
            <Link
              href={href(month, "default")}
              aria-current={scope === "default" ? "page" : undefined}
              className={scope === "default" ? "btn-primary" : "btn-secondary"}
            >
              Todo mês
            </Link>
            <Link
              href={href(month, "month")}
              aria-current={scope === "month" ? "page" : undefined}
              className={scope === "month" ? "btn-primary" : "btn-secondary"}
            >
              Só em <span className="capitalize">{label}</span>
            </Link>
          </nav>
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          {scope === "default"
            ? "Os valores salvos aqui valem para todos os meses, menos os ajustados à parte."
            : `Os valores salvos aqui valem só para ${label}; o resto continua no padrão.`}
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
          Renda esperada
          {badge(budget.income, formatBRL, { kind: "line", key: { kind: "income", categoryId: null, reserveId: null } })}
        </h2>
        <IncomeInput key={`${target}:${income}`} target={target} cents={income} reference={budget.incomeReference} />
        {income === 0 && <p className="text-sm text-muted-foreground">Informe a renda para dividir em proporções.</p>}
      </section>

      <section id="salary-extras" className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">13º e férias de {year}</h2>
          <p className="text-sm text-muted-foreground">
            Entram na previsão dos próximos meses como receitas previstas. Vale para o ano todo, não só para este mês.
          </p>
        </div>
        <SalaryExtrasEditor key={`${year}:${JSON.stringify(extras)}`} config={extras} salaryEstimate={salaryEstimate} />
      </section>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Divisão da renda</h2>
          <p className="text-sm text-muted-foreground">
            A renda cobre os grupos na ordem da prioridade: primeiro os fixos, depois reservas e investimento, por fim o dia a dia.
            A meta de cada grupo é em % da renda; o plano é o que as linhas de dentro somam.
          </p>
        </div>
        <ModelButtons
          target={target}
          models={[...MODELS, budget.reality]}
          current={Object.fromEntries(BUDGET_GROUPS.map((g) => [g, shareOfGroup(g)])) as Record<BudgetGroup, number | null>}
          income={income}
          labels={SHORT_LABELS}
        />
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="w-10 py-2 font-normal">Prior.</th>
              <th className="py-2 font-normal">Grupo</th>
              <th className="py-2 font-normal">Meta</th>
              <th className="py-2 text-right font-normal">No plano</th>
              <th className="py-2 pl-4 font-normal">Situação</th>
            </tr>
          </thead>
          <tbody>
            {BUDGET_GROUPS.map((group) => {
              const row = plan.groups[group];
              return (
                <tr key={group} className="border-b border-divider align-top">
                  <td className="py-3 text-muted-foreground tabular-nums">{row.priority}</td>
                  <td className="py-3 pr-4">
                    <a href={`#${group}`} className="font-medium hover:underline">
                      {GROUP_LABELS[group].label}
                    </a>
                    <p className="text-xs text-muted-foreground">{GROUP_LABELS[group].hint}</p>
                    {badge(budget.shares.get(group), pctText, { kind: "share", group })}
                  </td>
                  <td className="py-3 pr-4">
                    <ShareInput
                      key={`${target}:${group}:${row.shareBp}:${income}`}
                      target={target}
                      group={group}
                      label={GROUP_LABELS[group].label}
                      bp={row.shareBp}
                      income={income}
                    />
                  </td>
                  <td className="py-3 text-right tabular-nums">
                    {formatBRL(row.planned)}
                    <span className="block text-xs text-muted-foreground">{pctOf(row.planned, income)} da renda</span>
                  </td>
                  <td className="py-3 pl-4 text-xs">
                    <GroupStatus row={row} />
                    {income > 0 && row.funded < row.planned && (
                      <p className="mt-1 text-negative">a renda não cobre {formatBRL(row.planned - row.funded)}</p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <td className="py-3 font-medium">{toAssignTitle(plan.toAssign)}</td>
              <td className="py-3 text-xs text-muted-foreground">
                {plan.shareTotal > 0 && (
                  <span className={plan.shareTotal === 10000 ? "" : "text-warning"}>
                    metas somam {pctText(plan.shareTotal)}
                    {plan.shareTotal !== 10000 && (plan.shareTotal < 10000 ? " (sobra sem destino)" : " (passa da renda)")}
                  </span>
                )}
              </td>
              <td className={`py-3 text-right text-base font-semibold tabular-nums ${plan.toAssign < 0 ? "text-negative" : "text-positive"}`}>
                {formatBRL(Math.abs(plan.toAssign))}
              </td>
              <td className="py-3 pl-4 text-xs text-muted-foreground">
                {plan.toAssign < 0 ? "o plano passa da renda" : plan.toAssign > 0 ? "renda ainda sem destino" : null}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section id="fixed" className="space-y-3">
        <GroupHeading group="fixed" row={plan.groups.fixed}>
          Todos os recorrentes do mês, pagos e a pagar, de qualquer categoria. Eles não entram nos tetos. Parcelas também não estão
          aqui: contam no teto da categoria da compra.
        </GroupHeading>
        {plan.groups.fixed.planned === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum recorrente no mês.</p>
        ) : (
          <ul className="divide-y divide-divider text-sm">
            {RECURRING_KINDS.filter((kind) => (plan.fixedByKind.get(kind) ?? 0) > 0).map((kind) => (
              <li key={kind} className="flex justify-between py-1.5">
                <span title={KIND_LABELS[kind]}>{KIND_PLURAL[kind]}</span>
                <span className="tabular-nums">{formatBRL(plan.fixedByKind.get(kind) ?? 0)}</span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/planning/recurring" className="text-sm underline">
          Recorrentes
        </Link>
      </section>

      <section id="reserves" className="space-y-3">
        <GroupHeading group="reserves" row={plan.groups.reserves}>
          Quanto vai para cada reserva por mês. Já vem com o aporte que a meta precisa (com rendimento); a de emergência não tem
          prazo, então o valor é seu.
        </GroupHeading>
        {plan.reserves.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma reserva ativa.{" "}
            <Link href="/planning/reserves" className="underline">
              Criar em Reservas
            </Link>
          </p>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {plan.reserves.map((r) => (
                <tr key={r.reserveId} className="border-b border-divider">
                  <td className="py-2 pr-4">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.name}</span>
                      {badge(r.value, formatBRL, { kind: "line", key: { kind: "reserve", categoryId: null, reserveId: r.reserveId } })}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {r.suggested > 0 ? `a meta pede ${formatBRL(r.suggested)}/mês` : "sem prazo"}
                      {r.value === null && r.suggested > 0 && " · usando a sugestão"}
                    </span>
                  </td>
                  <td className="py-2 text-right">
                    <ReserveLineInput
                      key={`${target}:${r.reserveId}:${r.amount}:${income}`}
                      target={target}
                      reserveId={r.reserveId}
                      label={r.name}
                      cents={r.amount}
                      suggested={r.suggested}
                      income={income}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {(["essential", "lifestyle"] as const).map((group) => (
        <SpendingSection key={group} group={group} budget={budget} target={target} badge={badge} />
      ))}
    </div>
  );
}

function GroupHeading({ group, row, children }: { group: BudgetGroup; row: GroupPlan; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <h2 className="flex flex-wrap items-baseline gap-2 text-lg font-semibold">
        <span className="text-sm font-normal text-muted-foreground">P{row.priority}</span>
        <span className="flex-1">{GROUP_LABELS[group].label}</span>
        <span className="tabular-nums">{formatBRL(row.planned)}</span>
      </h2>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

/** Caps of one spending group, with what's left in each, and the uncapped categories estimated by average. */
function SpendingSection({
  group,
  budget,
  target,
  badge,
}: {
  group: SpendingGroup;
  budget: BudgetMonth;
  target: string | null;
  badge: Badge;
}) {
  const { plan } = budget;
  const income = plan.income;
  const caps = budget.caps.filter((c) => c.group === group);
  const uncapped = budget.uncapped.filter((c) => c.group === group);
  const estimated = uncapped.filter((c) => c.average + c.installments > 0);

  return (
    <section id={group} className="space-y-3">
      <GroupHeading group={group} row={plan.groups[group]}>
        O teto é só do gasto do dia a dia: recorrentes ficam em Fixos, parcelas entram no teto da categoria da compra. O teto de uma
        categoria principal inclui as subcategorias.
        {group === "lifestyle" && " A sugestão é a média de 3 meses menos 15%."}
      </GroupHeading>
      {caps.length > 0 && (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="py-2 font-normal">Categoria</th>
              <th className="py-2 font-normal">Teto</th>
              <th className="py-2 text-right font-normal">Parcelas</th>
              <th className="py-2 text-right font-normal">Gasto</th>
              <th className="py-2 text-right font-normal">Resta</th>
              <th className="py-2 text-right font-normal">Média 3m</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {caps.map((cap) => (
              <CapRow key={cap.categoryId} cap={cap} target={target} income={income} badge={badge} />
            ))}
          </tbody>
        </table>
      )}
      {estimated.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-soft">
            Sem teto, estimado pela média + parcelas:{" "}
            <span className="tabular-nums">{formatBRL(plan.uncapped[group])}</span> ({estimated.length})
          </summary>
          <ul className="mt-2 divide-y divide-divider">
            {estimated.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-1.5">
                <span className="flex-1">{c.name}</span>
                <span className="text-muted-foreground tabular-nums">
                  {formatBRL(c.average)}
                  {c.installments > 0 && ` + ${formatBRL(c.installments)} parcelas`}
                </span>
                <PrioritySelect categoryId={c.id} name={c.name} group={c.group} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {uncapped.length > 0 && <AddCap target={target} categories={uncapped} />}
    </section>
  );
}

function CapRow({ cap, target, income, badge }: { cap: BudgetCap; target: string | null; income: number; badge: Badge }) {
  const removable = target === null ? cap.value.source === "default" : cap.value.source === "month";
  const { progress } = cap;
  return (
    <tr className="border-b border-divider align-top">
      <td className={`py-2 pr-4 ${cap.parentId ? "pl-6" : ""}`}>
        <span className="flex flex-wrap items-center gap-2">
          <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: cap.color }} />
          <span className="font-medium">{cap.name}</span>
          {badge(cap.value, formatBRL, { kind: "line", key: { kind: "cap", categoryId: cap.categoryId, reserveId: null } })}
        </span>
        <span className="mt-1 block">
          <PrioritySelect categoryId={cap.categoryId} name={cap.name} group={cap.group} />
        </span>
        {cap.childCaps > cap.value.amount && (
          <span className="mt-0.5 block text-xs text-warning">os tetos das subcategorias somam {formatBRL(cap.childCaps)}, mais que este</span>
        )}
      </td>
      <td className="py-2 pr-4">
        <CapInput
          key={`${target}:${cap.categoryId}:${cap.value.amount}:${income}`}
          target={target}
          categoryId={cap.categoryId}
          label={cap.name}
          cents={cap.value.amount}
          income={income}
        />
        {cap.suggestion !== null && (
          <span className="mt-1 block text-xs text-muted-foreground">
            sugestão {formatBRL(cap.suggestion)} · <UseSuggestion target={target} categoryId={cap.categoryId} cents={cap.suggestion} />
          </span>
        )}
      </td>
      <td className={`py-2 text-right tabular-nums ${cap.installments > cap.value.amount ? "text-negative" : ""}`}>
        {formatBRL(cap.installments)}
      </td>
      <td className="py-2 text-right tabular-nums">{formatBRL(progress.actual)}</td>
      <td className={`py-2 text-right font-medium tabular-nums ${REMAINING_TONE[progress.status]}`}>
        {formatBRL(progress.remaining)}
        {progress.committed > 0 && (
          <span className="block text-xs font-normal text-muted-foreground">após {formatBRL(progress.committed)} a cair</span>
        )}
      </td>
      <td className="py-2 text-right tabular-nums text-muted-foreground">{formatBRL(cap.average)}</td>
      <td className="py-2 text-right">{removable && <RemoveCap target={target} categoryId={cap.categoryId} name={cap.name} />}</td>
    </tr>
  );
}

function GroupStatus({ row }: { row: GroupPlan }): ReactNode {
  if (row.target === null) return <span className="text-muted-foreground">sem meta</span>;
  if (row.group === "invest") return <span className="text-muted-foreground">reservado</span>;
  const diff = row.target - row.planned;
  return diff >= 0 ? (
    <span className="text-positive">dentro da meta · folga {formatBRL(diff)}</span>
  ) : (
    <span className="text-negative">passa da meta em {formatBRL(-diff)}</span>
  );
}
