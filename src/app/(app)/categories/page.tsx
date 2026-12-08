import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";
import { DetailPanel, LoadingWithPanel, PanelChips, PanelFigure, PanelNote, PanelProp, PanelProps, PanelSection, PanelTop } from "@/components/detail-panel";
import type { BudgetValue } from "@/features/budget/budget";
import { CapEditor, MonthBadge } from "@/features/budget/components/budget-editor";
import { averageSpent, historyOf, yearTotals, type BudgetItemKey, type CategoryMonth, type GroupMonth, type HistoryPoint } from "@/features/budget/month";
import { getBudgetHistory, getCategoryMonth, listCategoryTransactions, type CategoryMonthData, type CategoryTransaction } from "@/features/budget/queries";
import { CategoryActions, GroupActions } from "@/features/categories/components/panel-actions";
import { HistoryChart } from "@/features/categories/components/history-chart";
import { CountsToggle } from "@/features/categories/components/organize";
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
import { Button } from "@/components/ui/button";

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

const transactionsHref = (month: YearMonth, categoryIds: string[]) => `/transactions?${new URLSearchParams({ m: month, category: categoryIds.join(",") })}`;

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
        <div className="grid min-w-0 grid-cols-1 gap-8">
          <Summary data={data} />
          <CategoryList data={data} ctx={ctx} />
          <KindRules title="Regras de transferência" rules={rules.filter((r) => r.action === "transfer")} options={categories} />
          <KindRules title="Regras de renda" rules={rules.filter((r) => r.action === "income")} options={categories} />
        </div>
        <DetailPanel title={selection?.kind === "group" ? "Grupo de categorias" : "Categoria"} actions={panelActions(selection, data, categories, groupOptions)} closeHref={hrefFor(month)} hint="Clique numa categoria ou grupo para ver o histórico, o orçamento, as regras e as transações.">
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

function Big({ cents, size = "hero" }: { cents: number; size?: "hero" | "small" }) {
  const text = formatBRL(cents);
  const comma = text.lastIndexOf(",");
  const big = size === "hero" ? "t-figure" : "t-figure-sm";
  const small = size === "hero" ? "text-[24px]" : "text-lg";
  return (
    <p className={`mt-3.5 mb-1 ${big}`}>
      <span className="privacy:hidden">
        {text.slice(0, comma)}
        <span className={`${small} text-muted-foreground`}>{text.slice(comma)}</span>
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
        <h2 className="t-section">Gasto em {monthName(data.month)}</h2>
        <Big cents={spent} />
        {budget > 0 ? (
          <>
            <div className="mt-3.5 mb-2">
              <Bar fill={(spent / budget) * 100} over={left < 0} />
            </div>
            <p className="t-caption text-soft">
              de <span className="text-foreground"><Money cents={budget} /></span> orçados ·{" "}
              {left < 0 ? <span className="text-negative"><Money cents={-left} /> acima</span> : <>restam <span className="text-foreground"><Money cents={left} /></span></>}
            </p>
          </>
        ) : (
          <p className="t-caption text-soft">Sem orçamento: defina um na categoria (ou no grupo).</p>
        )}
      </div>
      <div className="md:border-l md:border-divider md:pl-5 max-md:border-t max-md:border-divider max-md:pt-4">
        <h2 className="t-section">Renda do mês</h2>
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
const HEADING = "t-section pt-6 pb-2";

function CategoryList({ data, ctx }: { data: CategoryMonthData; ctx: RowContext }) {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");
  const listed = data.ungrouped.filter((k) => k.spent !== 0 || k.budget !== null).sort((a, b) => b.spent - a.spent || byName(a, b));
  const idle = data.ungrouped.filter((k) => k.spent === 0 && k.budget === null);

  return (
    <section aria-label="Categorias do mês" className="flat tabular-nums">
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
            <Link href={transactionsHref(data.month, [UNCATEGORIZED])} className="flex items-center gap-2 text-muted-foreground hover:underline">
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
  return <span className="text-right text-soft">{value ? <Money cents={value.amount} format="amount" /> : <span className="text-muted-foreground">—</span>}</span>;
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
      <div className={`${ROW} rounded-lg px-2 py-2.5 text-[15px] font-medium hover:bg-brand-soft ${ctx.selection?.id === group.id ? "bg-brand-soft" : "bg-sunken"}`}>
        <Link href={hrefFor(ctx.month, { kind: "group", id: group.id })} className="min-w-0 truncate after:absolute after:inset-0 after:content-['']">
          {group.name}{" "}
          <span className="text-[13px] font-normal text-muted-foreground">
            · {group.categories.length} {group.categories.length === 1 ? "categoria" : "categorias"}
          </span>
        </Link>
        <span className="text-right"><Money cents={group.spent} format="amount" /></span>
        <span className="max-sm:hidden">{group.budget !== null && <Bar fill={(group.spent / Math.max(1, group.budget)) * 100} over={over} />}</span>
        <span className="text-right">{group.budget === null ? <span className="font-normal text-muted-foreground">—</span> : <span className="font-normal text-soft"><Money cents={group.budget} format="amount" /></span>}</span>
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
      <h2 className="t-section flex items-baseline justify-between">
        {title}
        <RuleDialog categories={options} trigger={<Button variant="link" className="text-xs font-normal">+ Regra</Button>} />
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

/** Spent per month, the budget as the dashed line (its legend edits it), and one sentence of totals. */
function History({
  points,
  month,
  current,
  budget,
  extra,
}: {
  points: HistoryPoint[];
  month: YearMonth;
  current: YearMonth;
  budget: ReactNode;
  extra?: ReactNode;
}) {
  const shown = points.filter((p) => p.month <= (month > current ? month : current)).slice(-CHART_MONTHS);
  const average = averageSpent(points, current, 3);
  const year = yearTotals(points)[0];
  return (
    <PanelSection>
      <div className="mb-1 flex justify-end">{budget}</div>
      <HistoryChart data={shown.map((p) => ({ month: p.month, label: monthShort(p.month), spent: p.spent, budget: p.budget }))} selected={month} />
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
          <Link href={href} className="text-[13px] text-primary hover:underline">
            Ver todas ›
          </Link>
        )
      }
    >
      {items.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Nenhuma em {monthName(month)}.</p>
      ) : (
        <ul className="text-[13px] tabular-nums">
          {items.map((t) => (
            <li key={t.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-baseline gap-2.5 py-1.5">
              <span className="text-muted-foreground">{formatShortDate(t.date)}</span>
              <span className="min-w-0">
                <span className="block truncate font-mono text-xs" title={t.description}>
                  {t.description}
                </span>
                {(t.category || t.paidByGoal) && (
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {t.category && (
                      <>
                        <ColorDot color={t.category.color} className="size-1.5" />
                        {t.category.name}
                      </>
                    )}
                    {t.category && t.paidByGoal && " · "}
                    {t.paidByGoal && `pago pela meta ${t.paidByGoal}`}
                  </span>
                )}
              </span>
              <span className={t.amount > 0 ? "text-positive" : ""}>
                <Money cents={Math.abs(t.amount)} format="amount" />
              </span>
            </li>
          ))}
        </ul>
      )}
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
            label={`Gasto em ${monthShort(month)}`}
            figure={<PanelFigure cents={spent} className={budget && spent > budget.amount ? "text-negative" : ""} />}
            note={<Left spent={spent} budget={budget?.amount ?? null} />}
          />
          <History
            points={points}
            month={month}
            current={current}
            budget={
              <span className="flex items-center gap-2">
                {budget?.source === "month" && <MonthBadge month={month} monthShort={monthShort(month)} owner={{ categoryId: category.id }} defaultAmount={budget.defaultAmount} />}
                <CapEditor month={month} monthName={monthName(month)} owner={{ categoryId: category.id }} name={category.name} value={budget} hints={hintsOf(points, month, current)} variant="legend" />
              </span>
            }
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

      <PanelSection>
        <PanelProps>
          <PanelProp label="Conta no gasto">
            <CountsToggle categoryId={category.id} excluded={category.excluded} />
          </PanelProp>
        </PanelProps>
      </PanelSection>

      {rules.length > 0 && (
        <PanelSection title="Regras" count={rules.length} aside={<ApplyRulesButton compact />}>
          <RuleList rules={rules} options={categories} />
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
        budget={
          group.budget !== null && (
            <span className="text-xs text-muted-foreground">
              - - orçamento <Money cents={group.budget} format="amount" />
            </span>
          )
        }
      />

      <PanelSection>
        <PanelProps>
          <PanelProp label="Não atribuído">
            <CapEditor
              month={month}
              monthName={monthName(month)}
              owner={{ groupId: group.id }}
              name={`${group.name} (não atribuído)`}
              value={group.unassigned}
              hints={hintsOf(points, month, current)}
              variant="prop"
            />
          </PanelProp>
        </PanelProps>
      </PanelSection>

      <PanelSection title="Categorias" count={group.categories.length}>
        <PanelChips items={group.categories.map(({ id, name, color }) => ({ id, name, color }))} />
      </PanelSection>

      <TransactionRows items={items} total={total} month={month} href={transactionsHref(month, group.categories.map((k) => k.id))} />
    </div>
  );
}
