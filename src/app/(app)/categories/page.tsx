import { EmptyState } from "@/components/empty-state";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { GaugeSummary } from "@/components/gauge-summary";
import { DetailPanel, LoadingWithPanel, PanelChips, PanelFigure, PanelNote, PanelSection, PanelTop, PanelTxRows, chipClass } from "@/components/detail-panel";
import { BudgetEditActions, BudgetEditProvider, BudgetFigure } from "@/features/budget/components/budget-editor";
import { averageSpent, historyOf, historyWindow, yearTotals, type BudgetItemKey, type CategoryMonth, type GroupMonth, type HistoryPoint } from "@/features/budget/month";
import { getBudgetHistory, getCategoryMonth, listCategoryTransactions, type CategoryMonthData, type CategoryTransaction } from "@/features/budget/queries";
import { CategoryActions, GroupActions } from "@/features/categories/components/panel-actions";
import { HistoryChart } from "@/features/categories/components/history-chart";
import { listCategories, type CategoryListItem } from "@/features/categories/queries";
import { budgetStatus, categoryBar, type BudgetStatus } from "@/features/categories/bar";
import { RuleDialog } from "@/features/rules/components/rule-form";
import { listRules, type RuleListItem } from "@/features/rules/queries";
import { MATCH_TYPE_LABELS } from "@/features/rules/schema";
import { UNCATEGORIZED } from "@/features/transactions/filters";
import { currentYearMonth, formatYearMonth, isValidYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { Money } from "@/features/privacy/components/money";
import { formatReais } from "@/lib/money";
import { RowsSkeleton } from "@/components/page-skeleton";

export default function CategoriesPage({ searchParams }: PageProps<"/categories">) {
  return (
    <Suspense fallback={<LoadingWithPanel />}>
      <CategoriesView searchParams={searchParams} />
    </Suspense>
  );
}

/** Months in the panel's chart. */
const CHART_MONTHS = 12;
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

const transactionsHref = (month: YearMonth, categoryIds: string[]) => `/transactions?${new URLSearchParams({ m: month, category: categoryIds.join(",") })}`;

/** The budget suggested when there is none: the recent average, or last month. */
function suggestedBudget(points: HistoryPoint[], month: YearMonth, current: YearMonth): number {
  return averageSpent(points, current, 3) || (points.find((p) => p.month === shiftYearMonth(month, -1))?.spent ?? 0);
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
  const budgeted = selection?.kind === "category" ? regular.find((k) => k.id === selection.id) : undefined;

  const actions = panelActions(selection, data, categories, groupOptions);
  const panel = (
    <DetailPanel
      title={selection?.kind === "group" ? "Grupo de categorias" : "Categoria"}
      actions={budgeted ? <BudgetEditActions>{actions}</BudgetEditActions> : actions}
      closeHref={hrefFor(month)}
      hint="Clique numa categoria ou grupo para ver o histórico, o orçamento, as regras e as transações.">
      {selection && (
        <Suspense fallback={<RowsSkeleton count={4} />}>
          {selection.kind === "category" ? (
            <CategoryPanel
              month={month}
              current={current}
              data={data}
              category={categories.find((k) => k.id === selection.id)!}
              points={pointsOf({ categoryId: selection.id })}
              rules={rules.filter((r) => r.categoryId === selection.id && r.action === "categorize")}
              categories={categories}
            />
          ) : (
            <GroupPanel
              month={month}
              current={current}
              group={data.groups.find((gr) => gr.id === selection.id)!}
              points={pointsOf({ groupId: selection.id })}
            />
          )}
        </Suspense>
      )}
    </DetailPanel>
  );

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4">
        <div className="grid min-w-0 grid-cols-1 gap-8">
          <Summary data={data} />
          <CategoryList data={data} ctx={ctx} />
        </div>
        {budgeted ? (
          <BudgetEditProvider key={budgeted.id} month={month} owner={{ categoryId: budgeted.id }} value={budgeted.budget} suggestion={suggestedBudget(pointsOf({ categoryId: budgeted.id }), month, current)}>
            {panel}
          </BudgetEditProvider>
        ) : (
          panel
        )}
      </div>
    </div>
  );
}

/** The panel bar's "⋯": the selected category's or group's actions. */
function panelActions(selection: Selection, data: CategoryMonthData, categories: CategoryListItem[], groups: { id: string; name: string }[]): ReactNode {
  if (selection?.kind === "category") {
    const category = categories.find((k) => k.id === selection.id);
    return category && <CategoryActions category={category} groups={groups} categories={categories} />;
  }
  if (selection?.kind === "group") {
    const group = data.groups.find((g) => g.id === selection.id);
    return group && <GroupActions group={{ id: group.id, name: group.name, categoryCount: group.categories.length }} />;
  }
  return null;
}

const STATUS_BG: Record<BudgetStatus, string> = { under: "bg-positive", near: "bg-warning", over: "bg-negative" };

/** The month's spending against the budget in its status color; without a budget, muted. */
function Bar({ fill, status }: { fill: number; status: BudgetStatus | null }) {
  return (
    <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-bar-soft">
      <span className={`block h-full rounded-full ${status ? STATUS_BG[status] : "bg-faint"}`} style={{ width: `${Math.min(100, fill)}%` }} />
    </div>
  );
}

/** Spent this month against the total budget, the gauge in the budget's colors. */
function Summary({ data }: { data: CategoryMonthData }) {
  const { spent, budget } = data.totals;
  const bar = categoryBar({ spent, cap: budget, average: 0 }, 0);
  return (
    <section aria-label="Resumo do mês" className="card">
      <GaugeSummary
        label="Gasto do orçamento"
        left={{ cents: spent, label: `gasto em ${monthName(data.month)}` }}
        right={budget > 0 ? { cents: budget, label: "orçamento total" } : { cents: null, label: "sem orçamento" }}
        fill={budget > 0 ? bar.fill : 0}
        tone={bar.over ? "negative" : bar.near ? "warning" : "positive"}
      />
    </section>
  );
}

type RowContext = {
  month: YearMonth;
  selection: Selection;
  /** The biggest spending listed, the scale of bars without a budget. */
  max: number;
};

// On the phone whole reais (ListAmount) leave room for the bar, and the figures' columns are as wide as the month's
// longest one (figureColumns): the bar sits between spending and budget with the same gap on each side, every row aligned.
// With values hidden the mask is wider than short figures: at least its width.
const ROW =
  "relative grid grid-cols-[minmax(0,1fr)_max(var(--spent-w),var(--mask-w,0ch))_4.5rem_max(var(--budget-w),var(--mask-w,0ch))] items-center gap-x-2.5 sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,1fr)_6.5rem] sm:gap-x-3";

/** The phone's figure columns, in ch (tabular digits are 1ch): the longest spending and budget of the list, in whole reais. */
function figureColumns(data: CategoryMonthData): CSSProperties {
  const width = (values: number[]) => `${Math.max(1, ...values.map((v) => formatReais(v).length))}ch`;
  const categories = [...data.ungrouped, ...data.groups.flatMap((g) => g.categories)];
  return {
    "--spent-w": width([...categories.map((k) => k.spent), ...data.groups.map((g) => g.spent), data.uncategorized.spent, ...data.excluded.map((k) => -k.net)]),
    "--budget-w": width([...categories.flatMap((k) => (k.budget ? [k.budget.amount] : [])), ...data.groups.flatMap((g) => (g.budget !== null ? [g.budget] : []))]),
  } as CSSProperties;
}
/** The leading slot of a row, the color dot or a group's chevron, so names line up. */
const LEAD = "flex w-3.5 shrink-0 justify-center";

type Item = { kind: "group"; group: GroupMonth } | { kind: "category"; category: CategoryMonth };

/** Two sections: the categories that count as spending (groups among them, by spending) and those outside it. */
function CategoryList({ data, ctx }: { data: CategoryMonthData; ctx: RowContext }) {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");
  const spentOf = (item: Item) => (item.kind === "group" ? item.group.spent : item.category.spent);
  const nameOf = (item: Item) => (item.kind === "group" ? item.group : item.category);
  const items: Item[] = [
    ...data.groups.map((group) => ({ kind: "group" as const, group })),
    ...data.ungrouped.filter((k) => k.spent !== 0 || k.budget !== null).map((category) => ({ kind: "category" as const, category })),
  ].sort((a, b) => spentOf(b) - spentOf(a) || byName(nameOf(a), nameOf(b)));
  const idle = data.ungrouped.filter((k) => k.spent === 0 && k.budget === null);

  return (
    <section aria-label="Categorias do mês" className="flat text-row text-sm tabular-nums privacy:[--mask-w:3ch]" style={figureColumns(data)}>
      <div className={`${ROW} pb-3`}>
        <h3 className="t-section">Categorias</h3>
        <span className="text-right text-xs text-muted-foreground">Gasto</span>
        <span />
        <span className="text-xs text-muted-foreground">Orçado</span>
      </div>
      <ul>
        {items.map((item) =>
          item.kind === "group" ? <GroupRows key={item.group.id} group={item.group} ctx={ctx} /> : <CategoryRow key={item.category.id} category={item.category} ctx={ctx} />,
        )}
        {data.uncategorized.spent !== 0 && (
          <li className={`${ROW} py-3 sm:py-2.5`}>
            <Link href={transactionsHref(data.month, [UNCATEGORIZED])} className="flex items-center gap-2 text-muted-foreground hover:underline">
              <span className={LEAD}>
                <ColorDot color={null} className="size-2" />
              </span>
              Sem categoria
            </Link>
            <span className="text-right sm:font-semibold"><ListAmount cents={data.uncategorized.spent} /></span>
            <span />
            <span className="text-muted-foreground max-sm:hidden">—</span>
          </li>
        )}
      </ul>
      {idle.length > 0 && (
        <details className="group/idle">
          <summary className="cursor-pointer py-2.5 text-caption text-muted-foreground marker:text-faint">
            {idle.length} sem gasto no mês
          </summary>
          <ul>
            {idle.map((k) => (
              <CategoryRow key={k.id} category={k} ctx={ctx} />
            ))}
          </ul>
        </details>
      )}

      <h3 className="t-section pt-11 pb-3">Fora do gasto</h3>
      {data.excluded.length === 0 ? (
        <EmptyState className="pt-2.5">Nenhuma categoria fora do gasto.</EmptyState>
      ) : (
        <ul className="text-muted-foreground">
          {data.excluded.map((k) => (
            <li key={k.id} className={`${ROW} py-3 sm:py-2.5 hover:bg-sunken ${selectedClass(ctx, k.id)}`}>
              <RowLink href={hrefFor(ctx.month, { kind: "category", id: k.id })} category={k} />
              <span className="text-right sm:font-semibold">{k.net === 0 ? "—" : <ListAmount cents={-k.net} />}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const selectedClass = (ctx: RowContext, id: string) => (ctx.selection?.id === id ? "bg-brand-soft hover:bg-brand-soft" : "");

/** The name as a link stretched over the whole row; controls in the row sit above it. */
/** A group's category indents only its name: the figures stay in their columns. */
function RowLink({ href, category, indent = false }: { href: string; category: { name: string; color: string }; indent?: boolean }) {
  return (
    <Link href={href} className={`flex min-w-0 items-center gap-2 after:absolute after:inset-0 after:content-[''] ${indent ? "pl-5" : ""}`}>
      <span className={LEAD}>
        <ColorDot color={category.color} className="size-2" />
      </span>
      <span className="truncate">{category.name}</span>
    </Link>
  );
}

/** The month's budget, as text: it is edited in the panel. */
function BudgetCell({ value }: { value: number | null }) {
  return <span className="text-muted-foreground sm:text-soft">{value !== null ? <ListAmount cents={value} /> : <span className="max-sm:hidden">—</span>}</span>;
}

/** A list amount: whole reais on the phone, where cents would squeeze the row; with cents from sm. */
function ListAmount({ cents }: { cents: number }) {
  return (
    <>
      <span className="sm:hidden"><Money cents={cents} format="reais" /></span>
      <span className="max-sm:hidden"><Money cents={cents} format="amount" /></span>
    </>
  );
}

/** Spent, the bar against the budget (muted without one) and the budget. */
function Figures({ spent, cap, ctx }: { spent: number; cap: number | null; ctx: RowContext }) {
  const bar = categoryBar({ spent, cap, average: 0 }, ctx.max);
  return (
    <>
      <span className="text-right sm:font-semibold"><ListAmount cents={spent} /></span>
      <span>
        <Bar fill={bar.fill} status={cap === null ? null : budgetStatus(spent, cap)} />
      </span>
      <BudgetCell value={cap} />
    </>
  );
}

function CategoryRow({ category, ctx, child = false }: { category: CategoryMonth; ctx: RowContext; child?: boolean }) {
  return (
    <li className={`${ROW} py-3 sm:py-2.5 hover:bg-sunken ${selectedClass(ctx, category.id)}`}>
      <RowLink href={hrefFor(ctx.month, { kind: "category", id: category.id })} category={category} indent={child} />
      <Figures spent={category.spent} cap={category.budget?.amount ?? null} ctx={ctx} />
    </li>
  );
}

/** A group among the categories: its row with its categories' totals, collapsing them. */
function GroupRows({ group, ctx }: { group: GroupMonth; ctx: RowContext }) {
  return (
    <li>
      <details open className="group/grp">
        <summary className={`${ROW} cursor-pointer list-none py-3 sm:py-2.5 font-medium hover:bg-sunken [&::-webkit-details-marker]:hidden ${selectedClass(ctx, group.id)}`}>
          <span className="flex min-w-0 items-center gap-2">
            <span className={`${LEAD} relative z-10`}>
              <ChevronRight aria-hidden className="size-3.5 text-muted-foreground transition-transform group-open/grp:rotate-90" />
            </span>
            <Link href={hrefFor(ctx.month, { kind: "group", id: group.id })} className="min-w-0 truncate after:absolute after:inset-0 after:content-['']">
              {group.name} <span className="text-xs font-normal text-muted-foreground">{group.categories.length}</span>
            </Link>
          </span>
          <Figures spent={group.spent} cap={group.budget} ctx={ctx} />
        </summary>
        <ul>
          {group.categories.map((k) => (
            <CategoryRow key={k.id} category={k} ctx={ctx} child />
          ))}
        </ul>
      </details>
    </li>
  );
}

/** Rules that set the kind (transfer, income) instead of a category. */
/** The category's rules as chips ("contém UBER"), each opening its form. */
function RuleChips({ rules, options }: { rules: RuleListItem[]; options: CategoryListItem[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {rules.map((rule) => (
        <RuleDialog
          key={rule.id}
          rule={rule}
          categories={options}
          trigger={
            <button type="button" className={chipClass()}>
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <span className="text-muted-foreground">{MATCH_TYPE_LABELS[rule.matchType].toLowerCase()}</span>
                {rule.matchType === "regex" ? <code className="truncate font-mono text-xs">{rule.pattern}</code> : <span className="truncate">{rule.pattern}</span>}
                {rule.priority !== 0 && <span className="text-muted-foreground">· prioridade {rule.priority}</span>}
              </span>
            </button>
          }
        />
      ))}
    </div>
  );
}

/** Spent per month, the budget as the dashed line (its legend edits it), and one sentence of totals. */
function History({
  points,
  month,
  current,
  extra,
}: {
  points: HistoryPoint[];
  month: YearMonth;
  current: YearMonth;
  extra?: ReactNode;
}) {
  const shown = historyWindow(points, month > current ? month : current, CHART_MONTHS);
  const average = averageSpent(points, current, 3);
  const year = yearTotals(points)[0];
  return (
    <PanelSection>
      <HistoryChart data={shown.map((p) => ({ month: p.month, label: monthShort(p.month).charAt(0).toUpperCase(), spent: p.spent, budget: p.budget }))} selected={month} />
      <PanelNote>
        {average !== null && (
          <>
            Média de 3 meses <Money cents={average} />
          </>
        )}
        {average !== null && year && " · "}
        {year && (
          <>
            <Money cents={year.spent} /> em {year.year}
          </>
        )}
        .{extra}
      </PanelNote>
    </PanelSection>
  );
}

/** "restam R$ 266" or "R$ 34 acima" in red, under the month's spending. */
function Left({ spent, budget }: { spent: number; budget: number | null }) {
  if (budget === null) return null;
  const left = budget - spent;
  return left < 0 ? (
    <span className="text-negative">
      <Money cents={-left} /> acima
    </span>
  ) : (
    <>
      restam <Money cents={left} />
    </>
  );
}

function TransactionRows({ items, total, month, href }: { items: CategoryTransaction[]; total: number; month: YearMonth; href: string }) {
  return (
    <PanelSection
      title="Transações"
      count={total}
      aside={
        total > 0 && (
          <Link href={href} className="text-caption text-primary hover:underline">
            Ver todas ›
          </Link>
        )
      }
    >
      <PanelTxRows
        rows={items.map((t) => ({ ...t, detail: t.paidByGoal && `pago pela meta ${t.paidByGoal}` }))}
        empty={`Nenhuma em ${monthName(month)}.`}
        format="amount"
      />
    </PanelSection>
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
}: {
  month: YearMonth;
  current: YearMonth;
  data: CategoryMonthData;
  category: CategoryListItem;
  points: HistoryPoint[];
  rules: RuleListItem[];
  categories: CategoryListItem[];
}) {
  const row = [...data.groups.flatMap((g) => g.categories), ...data.ungrouped, ...data.excluded].find((k) => k.id === category.id);
  const { items, total, paidByGoals } = await listCategoryTransactions([category.id], month, PANEL_TRANSACTIONS);
  const spent = row?.spent ?? 0;
  const budget = row?.budget ?? null;
  return (
    <div className="tabular-nums">
      {category.excluded ? (
        <PanelTop
          name={category.name}
          dot={category.color}
          label={`${row && row.net > 0 ? "Entrou" : "Saiu"} em ${monthShort(month)}`}
          figure={<PanelFigure cents={Math.abs(row?.net ?? 0)} />}
          note="fora do gasto"
        />
      ) : (
        <>
          <PanelTop
            name={category.name}
            dot={category.color}
            aside={
              <BudgetFigure
                monthShort={monthShort(month)}
                label={`Gasto em ${monthShort(month)}`}
                figure={<PanelFigure cents={spent} className={budget && spent > budget.amount ? "text-negative" : ""} />}
                note={budget ? <Left spent={spent} budget={budget.amount} /> : "sem orçamento"}
              />
            }
          />
          <History
            points={points}
            month={month}
            current={current}
            extra={
              paidByGoals > 0 && (
                <>
                  {" "}
                  Metas pagaram <Money cents={paidByGoals} /> em {monthName(month)}, fora do orçamento.
                </>
              )
            }
          />
        </>
      )}

      {rules.length > 0 && (
        <PanelSection title="Regras" count={rules.length}>
          <RuleChips rules={rules} options={categories} />
        </PanelSection>
      )}

      <TransactionRows items={items} total={total} month={month} href={transactionsHref(month, [category.id])} />
    </div>
  );
}

async function GroupPanel({
  month,
  current,
  group,
  points,
}: {
  month: YearMonth;
  current: YearMonth;
  group: GroupMonth;
  points: HistoryPoint[];
}) {
  const { items, total } = await listCategoryTransactions(group.categories.map((k) => k.id), month, PANEL_TRANSACTIONS);
  return (
    <div className="tabular-nums">
      <PanelTop
        name={group.name}
        label={`Gasto em ${monthShort(month)}`}
        figure={<PanelFigure cents={group.spent} className={group.budget !== null && group.spent > group.budget ? "text-negative" : ""} />}
        note={<Left spent={group.spent} budget={group.budget} />}
      />

      <History
        points={points}
        month={month}
        current={current}
      />

      <PanelSection title="Categorias" count={group.categories.length}>
        <PanelChips items={group.categories.map(({ id, name, color }) => ({ id, name, color }))} />
      </PanelSection>

      <TransactionRows items={items} total={total} month={month} href={transactionsHref(month, group.categories.map((k) => k.id))} />
    </div>
  );
}
