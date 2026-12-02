import { X } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { MonthNav } from "@/components/page-header";
import type { BudgetValue } from "@/features/budget/budget";
import { CapEditor, MonthBadge } from "@/features/budget/components/budget-editor";
import { averageSpent, historyOf, yearTotals, type BudgetItemKey, type CategoryMonth, type GroupMonth, type HistoryPoint } from "@/features/budget/month";
import { getBudgetHistory, getCategoryMonth, listCategoryTransactions, type CategoryMonthData } from "@/features/budget/queries";
import type { BudgetOwner } from "@/features/budget/schema";
import { CategoryDialog } from "@/features/categories/components/category-form";
import { GroupDialog } from "@/features/categories/components/group-form";
import { HistoryChart } from "@/features/categories/components/history-chart";
import { AddToGroup, OrganizeCategory } from "@/features/categories/components/organize";
import { listCategories, type CategoryListItem } from "@/features/categories/queries";
import { categoryBar } from "@/features/categories/bar";
import { ApplyRulesButton } from "@/features/rules/components/apply-rules-button";
import { RuleDialog } from "@/features/rules/components/rule-form";
import { listRules, type RuleListItem } from "@/features/rules/queries";
import { MATCH_TYPE_LABELS } from "@/features/rules/schema";
import { UNCATEGORIZED } from "@/features/transactions/filters";
import { currentYearMonth, formatShortDate, formatYearMonth, isValidYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL, formatAmount } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function CategoriesPage({ searchParams }: PageProps<"/categories">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <CategoriesView searchParams={searchParams} />
    </Suspense>
  );
}

/** Months in the panel's chart. */
const CHART_MONTHS = 6;
/** Transactions listed in a category's panel. */
const PANEL_TRANSACTIONS = 8;

const monthName = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!;
const monthShort = (ym: YearMonth) => monthName(ym).slice(0, 3);

type Selection = { kind: "category"; id: string } | { kind: "group"; id: string } | null;

/** The page's URL: the month and what is open in the panel. */
function hrefFor(month: YearMonth, selection: Selection = null): string {
  const params = new URLSearchParams({ m: month });
  if (selection) params.set(selection.kind === "category" ? "c" : "g", selection.id);
  return `/categories?${params}`;
}

const transactionsHref = (month: YearMonth, categoryId: string) => `/transactions?${new URLSearchParams({ m: month, category: categoryId })}`;

/** What a budget editor offers in one click: the recent average and last month. */
function hintsOf(points: HistoryPoint[], month: YearMonth, current: YearMonth) {
  return {
    average: averageSpent(points, current, 3) ?? 0,
    lastMonth: points.find((p) => p.month === shiftYearMonth(month, -1))?.spent ?? 0,
  };
}

async function CategoriesView({ searchParams }: Pick<PageProps<"/categories">, "searchParams">) {
  await requireSession();
  const { m, c, g } = await searchParams;
  const current = currentYearMonth();
  const month = typeof m === "string" && isValidYearMonth(m) ? m : current;
  const [data, history, categories, rules] = await Promise.all([getCategoryMonth(month), getBudgetHistory(), listCategories(), listRules()]);

  const regular = [...data.groups.flatMap((gr) => gr.categories), ...data.ungrouped];
  const selection: Selection =
    typeof c === "string" && categories.some((k) => k.id === c)
      ? { kind: "category", id: c }
      : typeof g === "string" && data.groups.some((gr) => gr.id === g)
        ? { kind: "group", id: g }
        : null;
  const pointsOf = (key: BudgetItemKey) => historyOf(history, key);
  const hints = (key: BudgetItemKey) => hintsOf(pointsOf(key), month, current);
  const max = Math.max(1, ...regular.map((k) => k.spent));
  const groupOptions = data.groups.map(({ id, name }) => ({ id, name }));
  const ctx: RowContext = { month, selection, max, hints };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold">Categorias</h1>
        <MonthNav prev={hrefFor(shiftYearMonth(month, -1), selection)} next={hrefFor(shiftYearMonth(month, 1), selection)} as="p" className="min-w-44 text-base font-normal text-soft">
          {formatYearMonth(month)}
        </MonthNav>
        <span className="ml-auto flex gap-2">
          <GroupDialog
            trigger={
              <button type="button" className="btn-secondary px-3 py-1.5 text-[13px]">
                + Grupo
              </button>
            }
          />
          <CategoryDialog
            groups={groupOptions}
            trigger={
              <button type="button" className="btn-secondary px-3 py-1.5 text-[13px]">
                + Categoria
              </button>
            }
          />
        </span>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <Summary data={data} />
          <CategoryList data={data} ctx={ctx} />
          <TransferRules rules={rules.filter((r) => r.action === "transfer")} options={categories} />
        </div>
        <aside
          aria-label="Detalhes"
          className={`card max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[85vh] max-lg:overflow-y-auto max-lg:rounded-b-none max-lg:shadow-lg lg:sticky lg:top-4 ${selection ? "" : "max-lg:hidden"}`}
        >
          {selection ? (
            <>
              <Link href={hrefFor(month)} className="float-right -mt-1 -mr-1 rounded-md p-1 text-muted-foreground hover:bg-sunken" aria-label="Fechar">
                <X className="size-4" aria-hidden />
              </Link>
              <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
                {selection.kind === "category" ? (
                  <CategoryPanel
                    month={month}
                    current={current}
                    data={data}
                    category={categories.find((k) => k.id === selection.id)!}
                    points={pointsOf({ categoryId: selection.id })}
                    rules={rules.filter((r) => r.categoryId === selection.id && r.action !== "transfer")}
                    categories={categories}
                    groups={groupOptions}
                  />
                ) : (
                  <GroupPanel
                    month={month}
                    current={current}
                    group={data.groups.find((gr) => gr.id === selection.id)!}
                    points={pointsOf({ groupId: selection.id })}
                    ungrouped={data.ungrouped}
                    categories={categories}
                  />
                )}
              </Suspense>
            </>
          ) : (
            <div className="grid min-h-80 place-items-center text-center">
              <div>
                <p className="font-medium">Selecione para ver detalhes</p>
                <p className="mt-1 text-[13px] text-muted-foreground">Clique numa categoria ou grupo para ver o histórico, o orçamento, as regras e as transações.</p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** "R$ 3.270,40" with the cents smaller. */
function Big({ cents, size = "hero" }: { cents: number; size?: "hero" | "small" }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  const big = size === "hero" ? "text-[34px]" : "text-2xl";
  const small = size === "hero" ? "text-xl" : "text-base";
  return (
    <p className={`mt-2 mb-1 ${big} leading-tight font-medium tracking-tight tabular-nums`}>
      {text.slice(0, comma)}
      <span className={`${small} font-normal text-muted-foreground`}>{text.slice(comma)}</span>
    </p>
  );
}

function Bar({ fill, over, muted = false }: { fill: number; over: boolean; muted?: boolean }) {
  return (
    <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-bar-soft">
      <span className={`block h-full rounded-full ${over ? "bg-negative" : muted ? "bg-faint" : "bg-primary"}`} style={{ width: `${Math.min(100, fill)}%` }} />
    </div>
  );
}

/** Spent against the month's budget, and the month's income beside it (only to compare). */
function Summary({ data }: { data: CategoryMonthData }) {
  const { spent, budget, income, left } = data.totals;
  const sources = [
    ...[...data.groups.flatMap((g) => g.categories), ...data.ungrouped].filter((k) => k.income > 0).map((k) => ({ id: k.id, name: k.name, color: k.color, amount: k.income })),
    ...(data.uncategorized.income > 0 ? [{ id: "none", name: "Sem categoria", color: null, amount: data.uncategorized.income }] : []),
  ].sort((a, b) => b.amount - a.amount);
  return (
    <section aria-label="Resumo do mês" className="card grid gap-5 tabular-nums md:grid-cols-[1.4fr_1fr]">
      <div>
        <h2 className="text-[13px] font-medium text-soft">Gasto em {monthName(data.month)}</h2>
        <Big cents={spent} />
        {budget > 0 ? (
          <>
            <div className="mt-2.5 mb-1.5">
              <Bar fill={(spent / budget) * 100} over={left < 0} />
            </div>
            <p className="text-[13px] text-muted-foreground">
              de <span className="text-foreground">{formatBRL(budget)}</span> orçados ·{" "}
              {left < 0 ? <span className="text-negative">{formatBRL(-left)} acima</span> : `restam ${formatBRL(left)}`}
            </p>
          </>
        ) : (
          <p className="text-[13px] text-muted-foreground">Sem orçamento: defina um na categoria (ou no grupo).</p>
        )}
      </div>
      <div className="md:border-l md:border-divider md:pl-5 max-md:border-t max-md:border-divider max-md:pt-4">
        <h2 className="text-[13px] font-medium text-soft">Renda do mês</h2>
        <Big cents={income} size="small" />
        {sources.length > 0 && (
          <ul className="mt-2 space-y-1 text-[13px]">
            {sources.map((s) => (
              <li key={s.id} className="flex justify-between gap-3">
                <span className="flex min-w-0 items-center gap-1.5">
                  <ColorDot color={s.color} className="size-2" />
                  <span className="truncate">{s.name}</span>
                </span>
                {formatAmount(s.amount)}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Só para comparar: a renda não entra na conta do orçamento.</p>
      </div>
    </section>
  );
}

type RowContext = {
  month: YearMonth;
  selection: Selection;
  /** The biggest spending listed, the scale of bars without a budget. */
  max: number;
  hints: (key: BudgetItemKey) => { average: number; lastMonth: number };
};

const ROW = "relative grid grid-cols-[minmax(0,1fr)_auto_6.5rem] items-center gap-x-3 sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,1fr)_6.5rem_6rem]";
const HEADING = "pt-5 pb-1.5 text-[13px] font-medium text-soft";

function CategoryList({ data, ctx }: { data: CategoryMonthData; ctx: RowContext }) {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");
  const listed = data.ungrouped.filter((k) => k.spent > 0 || k.budget !== null).sort((a, b) => b.spent - a.spent || byName(a, b));
  const idle = data.ungrouped.filter((k) => k.spent === 0 && k.budget === null && k.income === 0);
  const inflows = [...data.groups.flatMap((g) => g.categories), ...data.ungrouped].filter((k) => k.income > 0).sort((a, b) => b.income - a.income);

  return (
    <section aria-label="Categorias do mês" className="card tabular-nums">
      <div className={`${ROW} pb-2 text-xs text-muted-foreground`}>
        <span>Categoria</span>
        <span className="text-right">Gasto</span>
        <span className="max-sm:hidden" />
        <span className="text-right">Orçado</span>
        <span className="text-right max-sm:hidden">Restam</span>
      </div>

      {data.groups.map((group) => (
        <GroupBlock key={group.id} group={group} ctx={ctx} />
      ))}

      {data.groups.length > 0 && <h3 className={HEADING}>Sem grupo</h3>}
      <ul className="divide-y divide-divider border-t border-divider">
        {listed.map((k) => (
          <CategoryRow key={k.id} category={k} ctx={ctx} />
        ))}
        {data.uncategorized.spent > 0 && (
          <li className={`${ROW} py-2.5`}>
            <Link href={transactionsHref(data.month, UNCATEGORIZED)} className="flex items-center gap-2 text-muted-foreground hover:underline">
              <ColorDot color={null} className="size-2" />
              Sem categoria
            </Link>
            <span className="text-right">{formatAmount(data.uncategorized.spent)}</span>
            <span className="max-sm:hidden" />
            <span className="text-right text-muted-foreground">—</span>
            <span className="max-sm:hidden" />
          </li>
        )}
      </ul>
      {idle.length > 0 && (
        <details className="group/idle border-t border-divider">
          <summary className="cursor-pointer py-2.5 text-[13px] text-muted-foreground marker:text-faint">
            {idle.length} sem gasto no mês <span className="text-xs">({idle.map((k) => k.name).join(", ")})</span>
          </summary>
          <ul className="divide-y divide-divider border-t border-divider">
            {idle.map((k) => (
              <CategoryRow key={k.id} category={k} ctx={ctx} />
            ))}
          </ul>
        </details>
      )}

      {inflows.length > 0 && (
        <>
          <h3 className={HEADING}>
            Entradas do mês <span className="font-normal text-muted-foreground">· categorias que receberam mais do que gastaram</span>
          </h3>
          <ul className="divide-y divide-divider border-t border-divider">
            {inflows.map((k) => (
              <li key={k.id} className={`${ROW} py-2.5 hover:bg-sunken ${selectedClass(ctx, k.id)}`}>
                <RowLink href={hrefFor(ctx.month, { kind: "category", id: k.id })} category={k} />
                <span className="text-right text-positive">+{formatAmount(k.income)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className={HEADING}>Fora do gasto</h3>
      {data.excluded.length === 0 ? (
        <p className="border-t border-divider pt-2.5 text-[13px] text-muted-foreground">
          Nenhuma. Marque &quot;fora do gasto&quot; no painel de uma categoria (ex.: dinheiro que vai para investimentos) e ela aparece aqui, sem contar no gasto,
          na renda nem no orçamento.
        </p>
      ) : (
        <ul className="divide-y divide-divider border-t border-divider text-muted-foreground">
          {data.excluded.map((k) => (
            <li key={k.id} className={`${ROW} py-2.5 hover:bg-sunken ${selectedClass(ctx, k.id)}`}>
              <RowLink href={hrefFor(ctx.month, { kind: "category", id: k.id })} category={k} />
              <span className="text-right">{k.net === 0 ? "—" : formatAmount(-k.net)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const selectedClass = (ctx: RowContext, id: string) => (ctx.selection?.id === id ? "bg-brand-soft hover:bg-brand-soft" : "");

/** The name as a link stretched over the whole row; controls in the row sit above it. */
function RowLink({ href, category }: { href: string; category: { name: string; color: string } }) {
  return (
    <Link href={href} className="flex min-w-0 items-center gap-2 after:absolute after:inset-0 after:content-['']">
      <ColorDot color={category.color} className="size-2" />
      <span className="truncate">{category.name}</span>
    </Link>
  );
}

function BudgetCell({ owner, name, value, ctx }: { owner: BudgetOwner; name: string; value: BudgetValue | null; ctx: RowContext }) {
  const key: BudgetItemKey = "categoryId" in owner ? { categoryId: owner.categoryId } : { groupId: owner.groupId };
  const editor = <CapEditor month={ctx.month} monthName={monthName(ctx.month)} owner={owner} name={name} value={value} hints={ctx.hints(key)} />;
  return (
    <span className="relative z-10 flex items-center justify-end gap-1.5">
      {value ? (
        editor
      ) : (
        <>
          <span className="text-muted-foreground">—</span>
          <span className="opacity-0 group-hover/row:opacity-100 focus-within:opacity-100 max-sm:hidden">{editor}</span>
        </>
      )}
    </span>
  );
}

function CategoryRow({ category, ctx, child = false }: { category: CategoryMonth; ctx: RowContext; child?: boolean }) {
  const cap = category.budget?.amount ?? null;
  const bar = categoryBar({ spent: category.spent, cap, average: 0 }, ctx.max);
  return (
    <li className={`group/row ${ROW} py-2.5 hover:bg-sunken ${child ? "pl-5" : ""} ${selectedClass(ctx, category.id)}`}>
      <RowLink href={hrefFor(ctx.month, { kind: "category", id: category.id })} category={category} />
      <span className="text-right">{formatAmount(category.spent)}</span>
      <span className="max-sm:hidden">
        <Bar fill={bar.fill} over={bar.over} muted={cap === null} />
      </span>
      <BudgetCell owner={{ categoryId: category.id }} name={category.name} value={category.budget} ctx={ctx} />
      <span className={`text-right max-sm:hidden ${category.left !== null && category.left < 0 ? "text-negative" : ""}`}>
        {category.left === null ? <span className="text-muted-foreground">—</span> : formatAmount(category.left)}
      </span>
    </li>
  );
}

/** A group: a header with its totals over its categories, then its own (unassigned) budget. */
function GroupBlock({ group, ctx }: { group: GroupMonth; ctx: RowContext }) {
  const over = group.left !== null && group.left < 0;
  return (
    <div className="mb-3">
      <div className={`${ROW} rounded-lg px-2 py-2.5 font-semibold hover:bg-brand-soft ${ctx.selection?.id === group.id ? "bg-brand-soft" : "bg-sunken"}`}>
        <Link href={hrefFor(ctx.month, { kind: "group", id: group.id })} className="min-w-0 truncate after:absolute after:inset-0 after:content-['']">
          {group.name}{" "}
          <span className="text-xs font-normal text-muted-foreground">
            · {group.categories.length} {group.categories.length === 1 ? "categoria" : "categorias"}
          </span>
        </Link>
        <span className="text-right">{formatAmount(group.spent)}</span>
        <span className="max-sm:hidden">{group.budget !== null && <Bar fill={(group.spent / Math.max(1, group.budget)) * 100} over={over} />}</span>
        <span className="text-right">{group.budget === null ? <span className="font-normal text-muted-foreground">—</span> : formatAmount(group.budget)}</span>
        <span className={`text-right max-sm:hidden ${over ? "text-negative" : ""}`}>{group.left === null ? "" : formatAmount(group.left)}</span>
      </div>
      <ul className="divide-y divide-divider">
        {group.categories.map((k) => (
          <CategoryRow key={k.id} category={k} ctx={ctx} child />
        ))}
        <li className={`group/row ${ROW} py-2 pl-5 text-[13px] text-muted-foreground`}>
          <span>Não atribuído do grupo</span>
          <span />
          <span className="max-sm:hidden" />
          <BudgetCell owner={{ groupId: group.id }} name={`${group.name} (não atribuído)`} value={group.unassigned} ctx={ctx} />
          <span className="max-sm:hidden" />
        </li>
      </ul>
    </div>
  );
}

function TransferRules({ rules, options }: { rules: RuleListItem[]; options: CategoryListItem[] }) {
  if (rules.length === 0) return null;
  return (
    <section aria-label="Regras de transferência" className="card">
      <h2 className="flex items-baseline justify-between text-[13px] font-medium text-soft">
        Regras de transferência
        <RuleDialog categories={options} trigger={<button className="text-xs font-normal text-primary hover:underline">+ Regra</button>} />
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">Marcam a transação como transferência entre contas suas: fica fora do gasto e da renda.</p>
      <RuleList rules={rules} options={options} />
    </section>
  );
}

function RuleList({ rules, options }: { rules: RuleListItem[]; options: CategoryListItem[] }) {
  return (
    <ul className="mt-2 divide-y divide-divider text-sm">
      {rules.map((rule) => (
        <li key={rule.id}>
          <RuleDialog
            rule={rule}
            categories={options}
            trigger={
              <button type="button" className="flex w-full items-center gap-2 py-2 text-left hover:bg-sunken">
                <span className="w-16 shrink-0 text-xs text-muted-foreground">{MATCH_TYPE_LABELS[rule.matchType]}</span>
                <code className="min-w-0 flex-1 truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{rule.pattern}</code>
                <span className="text-xs text-muted-foreground tabular-nums">prioridade {rule.priority}</span>
              </button>
            }
          />
        </li>
      ))}
    </ul>
  );
}

function PanelSection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-4 border-t border-divider pt-4">
      <h3 className="mb-2 flex items-baseline justify-between gap-2 text-[13px] font-medium text-soft">
        {title}
        {action}
      </h3>
      {children}
    </section>
  );
}

/** Spent against the budget, with the budget editable. */
function BudgetBlock({
  month,
  owner,
  name,
  spent,
  budget,
  value,
  hints,
  editable = true,
}: {
  month: YearMonth;
  owner: BudgetOwner;
  name: string;
  spent: number;
  budget: number | null;
  value: BudgetValue | null;
  hints: { average: number; lastMonth: number };
  editable?: boolean;
}) {
  const left = budget === null ? null : budget - spent;
  return (
    <div className="tabular-nums">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[22px] font-medium">{formatBRL(spent)}</span>
        <span className="text-[13px] text-muted-foreground">
          {budget !== null && !editable && <>de {formatAmount(budget)}</>}
          {editable && (
            <span className="inline-flex items-center gap-1.5">
              {value ? "de" : null}
              <CapEditor month={month} monthName={monthName(month)} owner={owner} name={name} value={value} hints={hints} />
            </span>
          )}
        </span>
      </div>
      {budget !== null && (
        <>
          <div className="mt-2 mb-1.5">
            <Bar fill={(spent / Math.max(1, budget)) * 100} over={left! < 0} />
          </div>
          <p className="flex flex-wrap justify-between gap-2 text-[13px] text-muted-foreground">
            {left! < 0 ? <span className="text-negative">{formatBRL(-left!)} acima</span> : <span>restam {formatBRL(left!)}</span>}
            {value?.source === "month" && <MonthBadge month={month} monthShort={monthShort(month)} owner={owner} defaultAmount={value.defaultAmount} />}
          </p>
        </>
      )}
    </div>
  );
}

function History({ points, month, current }: { points: HistoryPoint[]; month: YearMonth; current: YearMonth }) {
  const shown = points.filter((p) => p.month <= (month > current ? month : current)).slice(-CHART_MONTHS);
  const average = averageSpent(points, current, 3);
  const years = yearTotals(points);
  return (
    <>
      <PanelSection title="Por mês" action={<span className="text-xs font-normal text-muted-foreground">- - orçamento</span>}>
        <HistoryChart data={shown.map((p) => ({ month: p.month, label: monthShort(p.month), spent: p.spent, budget: p.budget }))} selected={month} />
      </PanelSection>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[13px] tabular-nums">
        <div className="rounded-lg bg-sunken px-2.5 py-2">
          <span className="text-muted-foreground">Média 3 meses</span>
          <b className="block text-[15px] font-medium">{average === null ? "—" : formatBRL(average)}</b>
        </div>
        {years.slice(0, 1).map((y) => (
          <div key={y.year} className="rounded-lg bg-sunken px-2.5 py-2">
            <span className="text-muted-foreground">Total em {y.year}</span>
            <b className="block text-[15px] font-medium">{formatBRL(y.spent)}</b>
          </div>
        ))}
        {years.slice(1).map((y) => (
          <p key={y.year} className="col-span-2 flex justify-between text-xs text-muted-foreground">
            <span>Total em {y.year}</span>
            {formatBRL(y.spent)}
          </p>
        ))}
      </div>
    </>
  );
}

async function CategoryPanel({
  month,
  current,
  data,
  category,
  points,
  rules,
  categories,
  groups,
}: {
  month: YearMonth;
  current: YearMonth;
  data: CategoryMonthData;
  category: CategoryListItem;
  points: HistoryPoint[];
  rules: RuleListItem[];
  categories: CategoryListItem[];
  groups: { id: string; name: string }[];
}) {
  const row = [...data.groups.flatMap((g) => g.categories), ...data.ungrouped, ...data.excluded].find((k) => k.id === category.id);
  const { items, total, paidByGoals } = await listCategoryTransactions(category.id, month, PANEL_TRANSACTIONS);
  const groupName = data.groups.find((g) => g.id === category.groupId)?.name;
  return (
    <div className="tabular-nums">
      <h2 className="flex items-center gap-2 pr-7 text-lg font-semibold">
        <ColorDot color={category.color} />
        <span className="min-w-0 truncate">{category.name}</span>
        <CategoryDialog
          category={category}
          groups={groups}
          trigger={
            <button type="button" className="btn-secondary ml-auto px-2.5 py-0.5 text-xs font-normal">
              Editar
            </button>
          }
        />
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {total} {total === 1 ? "transação" : "transações"} em {monthName(month)} · {category.excluded ? "fora do gasto" : groupName ? `grupo ${groupName}` : "sem grupo"}
      </p>

      <div className="mt-3">
        {category.excluded ? (
          <p className="text-[13px] text-muted-foreground">
            Fora do gasto: {row && row.net !== 0 ? `${formatBRL(Math.abs(row.net))} ${row.net < 0 ? "saíram" : "entraram"} em ${monthName(month)}, ` : ""}sem contar no
            gasto, na renda nem no orçamento.
          </p>
        ) : row && row.income > 0 ? (
          <p className="text-[13px]">
            <span className="text-[22px] font-medium text-positive">+{formatBRL(row.income)}</span>
            <span className="block text-muted-foreground">recebeu mais do que gastou em {monthName(month)}: entra na renda do mês.</span>
          </p>
        ) : (
          <BudgetBlock
            month={month}
            owner={{ categoryId: category.id }}
            name={category.name}
            spent={row?.spent ?? 0}
            budget={row?.budget?.amount ?? null}
            value={row?.budget ?? null}
            hints={hintsOf(points, month, current)}
          />
        )}
        {paidByGoals > 0 && (
          <p className="mt-1.5 text-xs text-muted-foreground">+ {formatBRL(paidByGoals)} pago por metas em {monthName(month)}, fora do orçamento.</p>
        )}
      </div>

      <History points={points} month={month} current={current} />

      <PanelSection
        title="Regras"
        action={
          <RuleDialog
            categories={categories}
            defaults={{ categoryId: category.id }}
            trigger={<button className="text-xs font-normal text-primary hover:underline">+ Regra</button>}
          />
        }
      >
        {rules.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma regra. Transações que batem com uma regra recebem esta categoria ao chegar.</p>
        ) : (
          <>
            <RuleList rules={rules} options={categories} />
            <div className="mt-2">
              <ApplyRulesButton compact />
            </div>
          </>
        )}
      </PanelSection>

      <PanelSection title="Organizar">
        <OrganizeCategory categoryId={category.id} groupId={category.groupId} excluded={category.excluded} groups={groups} />
      </PanelSection>

      <PanelSection
        title={`Transações de ${monthName(month)}`}
        action={
          total > 0 && (
            <Link href={transactionsHref(month, category.id)} className="text-xs font-normal text-primary hover:underline">
              Ver todas ›
            </Link>
          )
        }
      >
        {items.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma.</p>
        ) : (
          <ul className="divide-y divide-divider text-[13px]">
            {items.map((t) => (
              <li key={t.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-2 py-1.5">
                <span className="text-muted-foreground">{formatShortDate(t.date)}</span>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate" title={t.description}>
                    {t.description}
                  </span>
                  {t.paidByGoal && (
                    <span className="shrink-0 rounded bg-muted px-1.5 text-[11px] text-soft" title={`Pago pela meta ${t.paidByGoal}`}>
                      pago pela meta
                    </span>
                  )}
                </span>
                <span className={t.amount > 0 ? "text-positive" : ""}>{t.amount > 0 ? `+${formatAmount(t.amount)}` : formatAmount(-t.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        {total > items.length && <p className="mt-1.5 text-xs text-muted-foreground">+ {total - items.length} transações</p>}
      </PanelSection>
    </div>
  );
}

function GroupPanel({
  month,
  current,
  group,
  points,
  ungrouped,
  categories,
}: {
  month: YearMonth;
  current: YearMonth;
  group: GroupMonth;
  points: HistoryPoint[];
  ungrouped: CategoryMonth[];
  categories: CategoryListItem[];
}) {
  const candidates = ungrouped.map(({ id, name }) => ({ id, name })).filter((k) => categories.some((c) => c.id === k.id));
  return (
    <div className="tabular-nums">
      <h2 className="flex items-center gap-2 pr-7 text-lg font-semibold">
        <span className="min-w-0 truncate">{group.name}</span>
        <span className="text-xs font-normal text-muted-foreground">grupo</span>
        <GroupDialog
          group={{ id: group.id, name: group.name, categoryCount: group.categories.length }}
          trigger={
            <button type="button" className="btn-secondary ml-auto px-2.5 py-0.5 text-xs font-normal">
              Renomear
            </button>
          }
        />
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Junta {group.categories.length} {group.categories.length === 1 ? "categoria" : "categorias"} · não recebe transações
      </p>

      <div className="mt-3">
        <BudgetBlock
          month={month}
          owner={{ groupId: group.id }}
          name={group.name}
          spent={group.spent}
          budget={group.budget}
          value={null}
          hints={hintsOf(points, month, current)}
          editable={false}
        />
      </div>

      <PanelSection title="Orçamento do grupo">
        <ul className="divide-y divide-divider text-[13px]">
          {group.categories.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-2 py-1.5">
              <Link href={hrefFor(month, { kind: "category", id: k.id })} className="flex min-w-0 items-center gap-1.5 hover:underline">
                <ColorDot color={k.color} className="size-2" />
                <span className="truncate">{k.name}</span>
              </Link>
              {k.budget ? formatAmount(k.budget.amount) : <span className="text-muted-foreground">—</span>}
            </li>
          ))}
          <li className="flex items-center justify-between gap-2 py-1.5">
            <span>
              Não atribuído
              <span className="block text-xs text-muted-foreground">para não orçar cada categoria, ou cobrir estouros</span>
            </span>
            <CapEditor
              month={month}
              monthName={monthName(month)}
              owner={{ groupId: group.id }}
              name={`${group.name} (não atribuído)`}
              value={group.unassigned}
              hints={hintsOf(points, month, current)}
            />
          </li>
          <li className="flex justify-between py-1.5 font-medium">
            <span>Total</span>
            {group.budget === null ? "—" : formatAmount(group.budget)}
          </li>
        </ul>
      </PanelSection>

      <History points={points} month={month} current={current} />

      <PanelSection title="Categorias">
        <p className="mb-2 text-[13px] text-muted-foreground">Para tirar uma categoria do grupo, abra a categoria e escolha &quot;Sem grupo&quot;.</p>
        <AddToGroup groupId={group.id} candidates={candidates} />
      </PanelSection>
    </div>
  );
}
