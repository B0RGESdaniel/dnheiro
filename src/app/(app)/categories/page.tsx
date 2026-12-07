import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { DetailPanel, panelActionClass, LoadingWithPanel } from "@/components/detail-panel";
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
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";
import { maskMoney } from "@/features/privacy/privacy";

export default function CategoriesPage({ searchParams }: PageProps<"/categories">) {
  return (
    <Suspense fallback={<LoadingWithPanel />}>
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
  const max = Math.max(1, ...regular.map((k) => k.spent));
  const groupOptions = data.groups.map(({ id, name }) => ({ id, name }));
  const ctx: RowContext = { month, selection, max };

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4">
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <Summary data={data} />
          <CategoryList data={data} ctx={ctx} />
          <KindRules title="Regras de transferência" rules={rules.filter((r) => r.action === "transfer")} options={categories} />
          <KindRules title="Regras de renda" rules={rules.filter((r) => r.action === "income")} options={categories} />
        </div>
        <DetailPanel title={selection?.kind === "group" ? "Grupo" : "Categoria"} actions={panelActions(selection, data, categories, groupOptions)} closeHref={hrefFor(month)} hint="Clique numa categoria ou grupo para ver o histórico, o orçamento, as regras e as transações.">
          {selection && (
            <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
              {selection.kind === "category" ? (
                <CategoryPanel
                  month={month}
                  current={current}
                  data={data}
                  category={categories.find((k) => k.id === selection.id)!}
                  points={pointsOf({ categoryId: selection.id })}
                  rules={rules.filter((r) => r.categoryId === selection.id && r.action === "categorize")}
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
          )}
        </DetailPanel>
      </div>
    </div>
  );
}

/** "R$ 3.270,40" with the cents smaller. */
/** The panel bar's action: editing the selected category, renaming the selected group. */
function panelActions(selection: Selection, data: CategoryMonthData, categories: CategoryListItem[], groups: { id: string; name: string }[]): ReactNode {
  if (selection?.kind === "category") {
    const category = categories.find((k) => k.id === selection.id);
    return category && <CategoryDialog category={category} groups={groups} trigger={<button type="button" className={panelActionClass}>Editar</button>} />;
  }
  if (selection?.kind === "group") {
    const group = data.groups.find((g) => g.id === selection.id);
    return (
      group && (
        <GroupDialog
          group={{ id: group.id, name: group.name, categoryCount: group.categories.length }}
          trigger={<button type="button" className={panelActionClass}>Renomear</button>}
        />
      )
    );
  }
  return null;
}

function Big({ cents, size = "hero" }: { cents: number; size?: "hero" | "small" }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  const big = size === "hero" ? "text-[34px]" : "text-2xl";
  const small = size === "hero" ? "text-xl" : "text-base";
  return (
    <p className={`mt-2 mb-1 ${big} leading-tight font-medium tracking-tight tabular-nums`}>
      <span className="privacy:hidden">
        {text.slice(0, comma)}
        <span className={`${small} font-normal text-muted-foreground`}>{text.slice(comma)}</span>
      </span>
      <span className="hidden privacy:inline">{maskMoney(cents, "brl")}</span>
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
              de <span className="text-foreground"><Money cents={budget} /></span> orçados ·{" "}
              {left < 0 ? <span className="text-negative"><Money cents={-left} /> acima</span> : <>restam <Money cents={left} /></>}
            </p>
          </>
        ) : (
          <p className="text-[13px] text-muted-foreground">Sem orçamento: defina um na categoria (ou no grupo).</p>
        )}
      </div>
      <div className="md:border-l md:border-divider md:pl-5 max-md:border-t max-md:border-divider max-md:pt-4">
        <h2 className="text-[13px] font-medium text-soft">Renda do mês</h2>
        <Big cents={income} size="small" />
      </div>
    </section>
  );
}

type RowContext = {
  month: YearMonth;
  selection: Selection;
  /** The biggest spending listed, the scale of bars without a budget. */
  max: number;
};

const ROW = "relative grid grid-cols-[minmax(0,1fr)_auto_6.5rem] items-center gap-x-3 sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,1fr)_6.5rem]";
const HEADING = "pt-5 pb-1.5 text-[13px] font-medium text-soft";

function CategoryList({ data, ctx }: { data: CategoryMonthData; ctx: RowContext }) {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");
  const listed = data.ungrouped.filter((k) => k.spent !== 0 || k.budget !== null).sort((a, b) => b.spent - a.spent || byName(a, b));
  const idle = data.ungrouped.filter((k) => k.spent === 0 && k.budget === null);

  return (
    <section aria-label="Categorias do mês" className="card tabular-nums">
      <div className={`${ROW} pb-2 text-xs text-muted-foreground`}>
        <span>Categoria</span>
        <span className="text-right">Gasto</span>
        <span className="max-sm:hidden" />
        <span className="text-right">Orçado</span>
      </div>

      {data.groups.map((group) => (
        <GroupBlock key={group.id} group={group} ctx={ctx} />
      ))}

      {data.groups.length > 0 && <h3 className={HEADING}>Sem grupo</h3>}
      <ul className="divide-y divide-divider border-t border-divider">
        {listed.map((k) => (
          <CategoryRow key={k.id} category={k} ctx={ctx} />
        ))}
        {data.uncategorized.spent !== 0 && (
          <li className={`${ROW} py-2.5`}>
            <Link href={transactionsHref(data.month, UNCATEGORIZED)} className="flex items-center gap-2 text-muted-foreground hover:underline">
              <ColorDot color={null} className="size-2" />
              Sem categoria
            </Link>
            <span className="text-right"><Money cents={data.uncategorized.spent} format="amount" /></span>
            <span className="max-sm:hidden" />
            <span className="text-right text-muted-foreground">—</span>
          </li>
        )}
      </ul>
      {idle.length > 0 && (
        <details className="group/idle border-t border-divider">
          <summary className="cursor-pointer py-2.5 text-[13px] text-muted-foreground marker:text-faint">
            {idle.length} sem gasto no mês
          </summary>
          <ul className="divide-y divide-divider border-t border-divider">
            {idle.map((k) => (
              <CategoryRow key={k.id} category={k} ctx={ctx} />
            ))}
          </ul>
        </details>
      )}

      <h3 className={HEADING}>Fora do gasto</h3>
      {data.excluded.length === 0 ? (
        <p className="border-t border-divider pt-2.5 text-[13px] text-muted-foreground">Nenhuma.</p>
      ) : (
        <ul className="divide-y divide-divider border-t border-divider text-muted-foreground">
          {data.excluded.map((k) => (
            <li key={k.id} className={`${ROW} py-2.5 hover:bg-sunken ${selectedClass(ctx, k.id)}`}>
              <RowLink href={hrefFor(ctx.month, { kind: "category", id: k.id })} category={k} />
              <span className="text-right">{k.net === 0 ? "—" : <Money cents={-k.net} format="amount" />}</span>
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

/** The month's budget, as text: it is edited in the panel. */
function BudgetCell({ value }: { value: BudgetValue | null }) {
  return <span className="text-right">{value ? <Money cents={value.amount} format="amount" /> : <span className="text-muted-foreground">—</span>}</span>;
}

function CategoryRow({ category, ctx, child = false }: { category: CategoryMonth; ctx: RowContext; child?: boolean }) {
  const cap = category.budget?.amount ?? null;
  const bar = categoryBar({ spent: category.spent, cap, average: 0 }, ctx.max);
  return (
    <li className={`${ROW} py-2.5 hover:bg-sunken ${child ? "pl-5" : ""} ${selectedClass(ctx, category.id)}`}>
      <RowLink href={hrefFor(ctx.month, { kind: "category", id: category.id })} category={category} />
      <span className="text-right"><Money cents={category.spent} format="amount" /></span>
      <span className="max-sm:hidden">
        <Bar fill={bar.fill} over={bar.over} muted={cap === null} />
      </span>
      <BudgetCell value={category.budget} />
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
        <span className="text-right"><Money cents={group.spent} format="amount" /></span>
        <span className="max-sm:hidden">{group.budget !== null && <Bar fill={(group.spent / Math.max(1, group.budget)) * 100} over={over} />}</span>
        <span className="text-right">{group.budget === null ? <span className="font-normal text-muted-foreground">—</span> : <Money cents={group.budget} format="amount" />}</span>
      </div>
      <ul className="divide-y divide-divider">
        {group.categories.map((k) => (
          <CategoryRow key={k.id} category={k} ctx={ctx} child />
        ))}
        <li className={`${ROW} py-2 pl-5 text-[13px] text-muted-foreground`}>
          <span>Não atribuído do grupo</span>
          <span />
          <span className="max-sm:hidden" />
          <BudgetCell value={group.unassigned} />
        </li>
      </ul>
    </div>
  );
}

/** Rules that set the kind (transfer, income) instead of a category. */
function KindRules({ title, rules, options }: { title: string; rules: RuleListItem[]; options: CategoryListItem[] }) {
  if (rules.length === 0) return null;
  return (
    <section aria-label={title} className="card">
      <h2 className="flex items-baseline justify-between text-[13px] font-medium text-soft">
        {title}
        <RuleDialog categories={options} trigger={<button className="text-xs font-normal text-primary hover:underline">+ Regra</button>} />
      </h2>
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
        <span className="text-[22px] font-medium"><Money cents={spent} /></span>
        <span className="text-[13px] text-muted-foreground">
          {budget !== null && !editable && <>de <Money cents={budget} format="amount" /></>}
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
            {left! < 0 ? <span className="text-negative"><Money cents={-left!} /> acima</span> : <span>restam <Money cents={left!} /></span>}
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
          <b className="block text-[15px] font-medium">{average === null ? "—" : <Money cents={average} />}</b>
        </div>
        {years.slice(0, 1).map((y) => (
          <div key={y.year} className="rounded-lg bg-sunken px-2.5 py-2">
            <span className="text-muted-foreground">Total em {y.year}</span>
            <b className="block text-[15px] font-medium"><Money cents={y.spent} /></b>
          </div>
        ))}
        {years.slice(1).map((y) => (
          <p key={y.year} className="col-span-2 flex justify-between text-xs text-muted-foreground">
            <span>Total em {y.year}</span>
            <Money cents={y.spent} />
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
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <ColorDot color={category.color} />
        <span className="min-w-0 truncate">{category.name}</span>
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {total} {total === 1 ? "transação" : "transações"} em {monthName(month)} · {category.excluded ? "fora do gasto" : groupName ? `grupo ${groupName}` : "sem grupo"}
      </p>

      <div className="mt-3">
        {category.excluded ? (
          <p className="text-[13px] text-muted-foreground">
            Fora do gasto: {row && row.net !== 0 && (
              <>
                <Money cents={Math.abs(row.net)} /> {row.net < 0 ? "saíram" : "entraram"} em {monthName(month)},{" "}
              </>
            )}sem contar no
            gasto, na renda nem no orçamento.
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
          <p className="mt-1.5 text-xs text-muted-foreground">+ <Money cents={paidByGoals} /> pago por metas em {monthName(month)}, fora do orçamento.</p>
        )}
      </div>

      <History points={points} month={month} current={current} />

      <PanelSection
        title="Regras"
        action={
          <RuleDialog
            categories={categories}
            defaults={{ target: category.id }}
            trigger={<button className="text-xs font-normal text-primary hover:underline">+ Regra</button>}
          />
        }
      >
        {rules.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nenhuma regra.</p>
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
                <span className={t.amount > 0 ? "text-positive" : ""}>{t.amount > 0 ? <>+<Money cents={t.amount} format="amount" /></> : <Money cents={-t.amount} format="amount" />}</span>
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
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <span className="min-w-0 truncate">{group.name}</span>
        <span className="text-xs font-normal text-muted-foreground">grupo</span>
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
              {k.budget ? <Money cents={k.budget.amount} format="amount" /> : <span className="text-muted-foreground">—</span>}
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
            {group.budget === null ? "—" : <Money cents={group.budget} format="amount" />}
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
