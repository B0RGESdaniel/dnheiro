import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BUDGET_GROUPS, MODELS, type BudgetGroup, type BudgetValue, type GroupPlan } from "@/features/budget/budget";
import {
  AddCap,
  CapInput,
  IncomeInput,
  ModelButtons,
  MonthBadge,
  RemoveCap,
  ShareInput,
} from "@/features/budget/components/budget-editor";
import { getBudgetMonth } from "@/features/budget/queries";
import { currentYearMonth, formatYearMonth, isValidYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function BudgetPage({ searchParams }: PageProps<"/budget">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
      <BudgetView searchParams={searchParams} />
    </Suspense>
  );
}

const GROUP_LABELS: Record<BudgetGroup, { label: string; hint: string }> = {
  fixed: { label: "Fixas", hint: "Recorrentes e parcelas do mês" },
  variable: { label: "Variáveis", hint: "Gastos do dia a dia: tetos e categorias sem teto" },
  save: { label: "Guardar", hint: "Curto e médio prazo, para projetos" },
  invest: { label: "Investir", hint: "Longo prazo" },
};

function href(month: YearMonth, scope: "default" | "month"): string {
  const params = new URLSearchParams({ m: month });
  if (scope === "month") params.set("scope", "month");
  return `/budget?${params}`;
}

const pctOf = (cents: number, income: number) => (income > 0 ? `${Math.round((cents / income) * 100)}%` : "—");
const pctText = (bp: number) => `${(bp / 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

async function BudgetView({ searchParams }: Pick<PageProps<"/budget">, "searchParams">) {
  await requireSession();
  const { m, scope: rawScope } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const scope = rawScope === "month" ? "month" : "default";
  const target = scope === "month" ? month : null;
  const budget = await getBudgetMonth(month);
  const { plan } = budget;
  const income = plan.income;
  const label = formatYearMonth(month);
  // A subcategory's cap inside its parent's is a piece of it, not more money.
  const capsTotal = plan.caps.reduce((sum, c) => sum + (c.nested ? 0 : c.cap), 0);
  const shareOfGroup = (group: BudgetGroup) => budget.shares.get(group)?.amount ?? null;

  /** The month's badge for a value it adjusts. */
  const badge = (value: BudgetValue | null | undefined, defaultText: (amount: number) => string, reset: Parameters<typeof MonthBadge>[0]["reset"]) =>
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
      <header className="flex flex-wrap items-center gap-3">
        <Link href={href(shiftYearMonth(month, -1), scope)} className="btn-secondary" aria-label="Mês anterior">
          ←
        </Link>
        <h1 className="min-w-60 text-center text-2xl font-semibold">
          Orçamento · <span className="capitalize">{label}</span>
        </h1>
        <Link href={href(shiftYearMonth(month, 1), scope)} className="btn-secondary" aria-label="Próximo mês">
          →
        </Link>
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
      </header>
      <p className="-mt-6 text-sm text-zinc-500">
        {scope === "default"
          ? "Os valores salvos aqui valem para todos os meses, menos os ajustados à parte."
          : `Os valores salvos aqui valem só para ${label}; o resto continua no padrão.`}
      </p>

      <section className="space-y-2">
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
          Renda esperada
          {badge(budget.income, formatBRL, { kind: "line", key: { kind: "income", categoryId: null } })}
        </h2>
        <IncomeInput key={`${target}:${income}`} target={target} cents={income} reference={budget.incomeReference} />
        {income === 0 && <p className="text-sm text-zinc-500">Informe a renda para dividir em proporções.</p>}
      </section>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Divisão da renda</h2>
          <p className="text-sm text-zinc-500">
            A meta de cada grupo em % da renda, e quanto o plano do mês ocupa de verdade. Comece por um modelo e ajuste.
          </p>
        </div>
        <ModelButtons
          target={target}
          models={[...MODELS, budget.reality]}
          current={{ fixed: shareOfGroup("fixed"), variable: shareOfGroup("variable"), save: shareOfGroup("save"), invest: shareOfGroup("invest") }}
          income={income}
        />
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr className="border-b border-zinc-200">
              <th className="py-2 font-normal">Grupo</th>
              <th className="py-2 font-normal">Meta</th>
              <th className="py-2 text-right font-normal">No plano</th>
              <th className="py-2 pl-4 font-normal">Situação</th>
            </tr>
          </thead>
          <tbody>
            {BUDGET_GROUPS.map((group) => {
              const row = plan.groups[group];
              const value = budget.shares.get(group);
              return (
                <tr key={group} className="border-b border-zinc-100 align-top">
                  <td className="py-3 pr-4">
                    <p className="font-medium">{GROUP_LABELS[group].label}</p>
                    <p className="text-xs text-zinc-500">{GROUP_LABELS[group].hint}</p>
                    {badge(value, pctText, { kind: "share", group })}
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
                    <span className="block text-xs text-zinc-500">{pctOf(row.planned, income)} da renda</span>
                  </td>
                  <td className="py-3 pl-4 text-xs">
                    <GroupStatus row={row} />
                    {group === "fixed" && (
                      <p className="mt-1 text-zinc-500">
                        <Link href="/recurring" className="underline">
                          recorrentes
                        </Link>{" "}
                        {formatBRL(plan.fixedParts.fixed)} ·{" "}
                        <Link href="/bills" className="underline">
                          parcelas
                        </Link>{" "}
                        {formatBRL(plan.fixedParts.installments)}
                      </p>
                    )}
                    {group === "variable" && (
                      <p className="mt-1 text-zinc-500">
                        tetos {formatBRL(row.planned - plan.uncappedVariable)} · sem teto (média de 3 meses){" "}
                        {formatBRL(plan.uncappedVariable)}
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="py-3 font-medium">Livre</td>
              <td className="py-3 text-xs text-zinc-500">
                {plan.shareTotal > 0 && (
                  <span className={plan.shareTotal === 10000 ? "" : "text-amber-800"}>
                    metas somam {pctText(plan.shareTotal)}
                    {plan.shareTotal !== 10000 && (plan.shareTotal < 10000 ? " (sobra sem destino)" : " (passa da renda)")}
                  </span>
                )}
              </td>
              <td className={`py-3 text-right text-base font-semibold tabular-nums ${plan.free < 0 ? "text-red-700" : "text-green-700"}`}>
                {formatBRL(plan.free)}
              </td>
              <td className="py-3 pl-4 text-xs text-zinc-500">
                {plan.free < 0 ? `o plano passa da renda em ${formatBRL(-plan.free)}` : "renda menos tudo o que o plano ocupa"}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Tetos por categoria</h2>
          <p className="text-sm text-zinc-500">
            O teto cobre o gasto inteiro da categoria no mês, parcelas e recorrentes incluídos; o que eles já ocupam conta em Fixas,
            o resto em Variáveis. O teto de uma categoria principal inclui as subcategorias, e os tetos delas são partes dele.
          </p>
        </div>
        {budget.caps.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhum teto ainda.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr className="border-b border-zinc-200">
                <th className="py-2 font-normal">Categoria</th>
                <th className="py-2 font-normal">Teto</th>
                <th className="py-2 text-right font-normal">Parcelas e recorrentes</th>
                <th className="py-2 text-right font-normal">Média 3 meses</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {budget.caps.map((cap) => {
                const committed = cap.committed.installments + cap.committed.fixed;
                const removable = target === null ? cap.value.source === "default" : cap.value.source === "month";
                return (
                  <tr key={cap.categoryId} className="border-b border-zinc-100">
                    <td className={`py-2 pr-4 ${cap.parentId ? "pl-6" : ""}`}>
                      <span className="flex flex-wrap items-center gap-2">
                        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: cap.color }} />
                        <span className="font-medium">{cap.name}</span>
                        {badge(cap.value, formatBRL, { kind: "line", key: { kind: "cap", categoryId: cap.categoryId } })}
                      </span>
                      {cap.childCaps > cap.value.amount && (
                        <span className="mt-0.5 block text-xs text-amber-800">
                          os tetos das subcategorias somam {formatBRL(cap.childCaps)}, mais que este
                        </span>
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
                    </td>
                    <td className={`py-2 text-right tabular-nums ${committed > cap.value.amount ? "text-red-700" : ""}`}>
                      {formatBRL(committed)}
                    </td>
                    <td className="py-2 text-right tabular-nums text-zinc-500">{formatBRL(cap.average)}</td>
                    <td className="py-2 text-right">
                      {removable && <RemoveCap target={target} categoryId={cap.categoryId} name={cap.name} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {budget.uncapped.length > 0 && <AddCap target={target} categories={budget.uncapped} />}
        {budget.caps.length > 0 && (
          <CapsVersusTarget capsTotal={capsTotal} variable={plan.groups.variable} fixed={plan.groups.fixed} />
        )}
      </section>
    </div>
  );
}

function GroupStatus({ row }: { row: GroupPlan }): ReactNode {
  if (row.target === null) return <span className="text-zinc-500">sem meta</span>;
  if (row.group === "save" || row.group === "invest") return <span className="text-zinc-500">reservado</span>;
  const diff = row.target - row.planned;
  return diff >= 0 ? (
    <span className="text-green-700">dentro da meta · folga {formatBRL(diff)}</span>
  ) : (
    <span className="text-red-700">passa da meta em {formatBRL(-diff)}</span>
  );
}

/** The caps' sum against what Fixas and Variáveis allow together (caps include their commitments). */
function CapsVersusTarget({ capsTotal, variable, fixed }: { capsTotal: number; variable: GroupPlan; fixed: GroupPlan }) {
  return (
    <p className="text-sm text-zinc-600 tabular-nums">
      Soma dos tetos: {formatBRL(capsTotal)}
      {variable.target !== null && (
        <>
          {" "}
          · meta de Variáveis {formatBRL(variable.target)}
          {fixed.target !== null && ` (+ Fixas ${formatBRL(fixed.target)})`}
        </>
      )}
    </p>
  );
}

