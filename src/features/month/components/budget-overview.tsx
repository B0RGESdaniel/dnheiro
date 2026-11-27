import Link from "next/link";
import { rowsByGroup, type BudgetRow, type FixedRow, type GroupActual } from "@/features/budget/actual";
import { BUDGET_GROUPS, type BudgetGroup, type BudgetPlan } from "@/features/budget/budget";
import type { CapStatus } from "@/features/budget/progress";
import type { BudgetCap, UncappedCategory } from "@/features/budget/queries";
import type { YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

export const GROUP_LABELS: Record<BudgetGroup, string> = {
  fixed: "Fixos",
  reserves: "Reservas",
  invest: "Investir",
  essential: "Essenciais",
  lifestyle: "Estilo de vida",
};

const TONE: Record<CapStatus, { bar: string; text: string }> = {
  over: { bar: "bg-negative-strong", text: "text-negative" },
  "will-exceed": { bar: "bg-warning-strong", text: "text-warning" },
  near: { bar: "bg-warning-strong", text: "text-warning" },
  ok: { bar: "bg-bar", text: "text-muted-foreground" },
};

/** The name of what's left of the expected income once the plan is laid out; its amount reads unsigned. */
export function toAssignTitle(cents: number): string {
  if (cents === 0) return "Renda toda distribuída";
  return cents > 0 ? "Falta distribuir" : "Distribuído a mais";
}

/** "Falta distribuir R$ 300,00". */
export function toAssignLabel(cents: number): string {
  return cents === 0 ? toAssignTitle(cents) : `${toAssignTitle(cents)} ${formatBRL(Math.abs(cents))}`;
}

function groupStatus(real: number, planned: number, closed: boolean, reached = "no limite"): string {
  if (real === planned) return reached;
  if (real > planned) return `passou ${formatBRL(real - planned)}`;
  return closed ? `ficou ${formatBRL(planned - real)} abaixo` : `falta ${formatBRL(planned - real)}`;
}

function capStatus({ status, remaining }: BudgetCap["progress"]): string {
  switch (status) {
    case "over":
      return `estourou ${formatBRL(-remaining)}`;
    case "will-exceed":
      return `vai estourar ${formatBRL(-remaining)}`;
    case "near":
      return `perto · sobra ${formatBRL(remaining)}`;
    case "ok":
      return `sobra ${formatBRL(remaining)}`;
  }
}

type Props = {
  month: YearMonth;
  plan: BudgetPlan;
  caps: BudgetCap[];
  uncapped: UncappedCategory[];
  nets: ReadonlyMap<string, number>;
  actual: GroupActual;
  fixed: FixedRow[];
  /** Day-to-day spending without a category, outside the groups (positive cents). */
  uncategorized: number;
  /** A past month: what's left under the plan is no longer "missing". */
  closed: boolean;
  hrefFor: (categoryId: string | null) => string;
};

/**
 * Phone: name and amount, then bar and status underneath. From sm: one line, four columns.
 * The bar and status cells carry the order classes so the DOM reads in desktop order.
 */
const ROW_GRID = "grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(8rem,14rem)_1fr_11rem_10rem] sm:gap-y-0.5";
const BAR_CELL = "order-3 sm:order-none";
const STATUS_CELL = "order-4 text-right text-xs whitespace-nowrap sm:order-none";

/**
 * The month's budget, expected × real, group by group in the order the income funds them.
 * Fixos and the spending groups show what they really took. Fixos open into the fixed items'
 * categories, against what the month expects of them; the spending groups into their categories,
 * against the cap when there is one, else against their average. Reservas
 * and Investir are the plan only: what goes into them isn't measured here.
 */
export function BudgetOverview({ month, plan, caps, uncapped, nets, actual, fixed, uncategorized, closed, hrefFor }: Props) {
  const adjust = (
    <Link href={`/budget?m=${month}`} className="text-sm underline">
      Ajustar orçamento
    </Link>
  );
  const rows = rowsByGroup({ caps, uncapped, nets });

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold">Orçamento</h2>
        {plan.income > 0 && <span className="text-sm text-muted-foreground tabular-nums">renda esperada {formatBRL(plan.income)}</span>}
        <span className="ml-auto">{adjust}</span>
      </div>
      {plan.income <= 0 && <p className="text-sm text-muted-foreground">Defina a renda esperada e a divisão em proporções para ver o plano do mês.</p>}
      <ul className="space-y-2 text-sm">
        {BUDGET_GROUPS.map((group) => {
          const row = plan.groups[group];
          const real = group === "reserves" || group === "invest" ? null : actual[group];
          const groupRows = group === "essential" || group === "lifestyle" ? rows[group] : [];
          if (row.planned <= 0 && (real ?? 0) <= 0 && groupRows.length === 0 && (group !== "fixed" || fixed.length === 0)) return null;
          return (
            <li key={group} className="space-y-1">
              <div className={`${ROW_GRID} px-2 py-1 font-medium`}>
                <span>{GROUP_LABELS[group]}</span>
                {real === null ? <span className={BAR_CELL} /> : <AmountBar actual={real} expected={row.planned} />}
                <span className="text-right whitespace-nowrap tabular-nums">
                  {real === null ? formatBRL(row.planned) : formatBRL(real)}
                  {real !== null && <span className="font-normal text-muted-foreground"> de {formatBRL(row.planned)}</span>}
                </span>
                <span className={`${STATUS_CELL} font-normal text-muted-foreground`}>
                  {real === null ? "plano" : groupStatus(real, row.planned, closed, group === "fixed" ? "pago" : undefined)}
                </span>
              </div>
              {group === "fixed" && fixed.length > 0 && (
                <ul className="space-y-0.5">
                  {fixed.map((r) => (
                    <FixedCategoryRow key={r.categoryId ?? "none"} row={r} closed={closed} href={hrefFor(r.categoryId)} />
                  ))}
                </ul>
              )}
              {groupRows.length > 0 && (
                <ul className="space-y-0.5">
                  {groupRows.map((r) => (
                    <CategoryRow key={r.categoryId} row={r} href={hrefFor(r.categoryId)} />
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {uncategorized > 0 && (
        <Link href={hrefFor(null)} className={`${ROW_GRID} rounded-md px-2 py-1 text-sm hover:bg-sunken`}>
          <span className="flex min-w-0 items-center gap-2 font-medium">
            <Dot color={null} />
            Sem categoria
          </span>
          <span className={BAR_CELL} />
          <span className="text-right whitespace-nowrap tabular-nums">{formatBRL(uncategorized)}</span>
          <span className={`${STATUS_CELL} text-muted-foreground`}>fora dos grupos · classificar</span>
        </Link>
      )}
      {plan.income > 0 && (
        <p className={`text-sm font-medium tabular-nums ${plan.toAssign < 0 ? "text-negative" : "text-positive"}`}>
          {toAssignLabel(plan.toAssign)}
        </p>
      )}
    </section>
  );
}

/** Groups that should reach their target and may pass it: more saved is not a problem. */
const SAVING_GROUPS: readonly BudgetGroup[] = ["reserves", "invest"];

/**
 * A future month's budget: what the plan takes of each group against its target share of the
 * expected income. Nothing is real yet, so there are no categories to open: the forecast's
 * expenses below carry that detail.
 */
export function BudgetPlanBars({ month, plan }: { month: YearMonth; plan: BudgetPlan }) {
  const pct = (cents: number) => `${Math.round((cents / plan.income) * 100)}%`;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold">Orçamento</h2>
        {plan.income > 0 && <span className="text-sm text-muted-foreground tabular-nums">renda esperada {formatBRL(plan.income)}</span>}
        <Link href={`/budget?m=${month}`} className="ml-auto text-sm underline">
          Ajustar orçamento
        </Link>
      </div>
      {plan.income <= 0 ? (
        <p className="text-sm text-muted-foreground">Defina a renda esperada e a divisão em proporções para ver o plano do mês.</p>
      ) : (
        <>
          <ul className="space-y-1 text-sm">
            {BUDGET_GROUPS.map((group) => {
              const row = plan.groups[group];
              if (row.planned <= 0 && row.target === null) return null;
              const over = row.target !== null && row.planned > row.target;
              const bad = over && !SAVING_GROUPS.includes(group);
              return (
                <li key={group} className={`${ROW_GRID} px-2 py-1 font-medium`}>
                  <span>{GROUP_LABELS[group]}</span>
                  <PlanBar planned={row.planned} target={row.target} bad={bad} />
                  <span className="text-right whitespace-nowrap tabular-nums">
                    {formatBRL(row.planned)}
                    {row.target !== null && <span className="font-normal text-muted-foreground"> de {formatBRL(row.target)}</span>}
                  </span>
                  <span className={`${STATUS_CELL} font-normal ${bad ? "text-negative" : "text-muted-foreground"}`}>
                    {bad && row.target !== null
                      ? `passou ${formatBRL(row.planned - row.target)}`
                      : `${pct(row.planned)} · ${row.shareBp === null ? "sem meta" : `meta ${Math.round(row.shareBp / 100)}%`}`}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className={`text-sm font-medium tabular-nums ${plan.toAssign < 0 ? "text-negative" : "text-positive"}`}>
            {toAssignLabel(plan.toAssign)}
          </p>
        </>
      )}
    </section>
  );
}

/** The plan against the target; the target is marked when the plan passes it. Without a target, a plain bar. */
function PlanBar({ planned, target, bad }: { planned: number; target: number | null; bad: boolean }) {
  const scale = Math.max(target ?? planned, planned, 1);
  const pct = (v: number) => `${(Math.max(v, 0) / scale) * 100}%`;
  return (
    <span className={`relative h-2 overflow-hidden rounded-full bg-muted ${BAR_CELL}`}>
      <span className={`absolute inset-y-0 left-0 ${bad ? "bg-negative-strong" : "bg-bar"}`} style={{ width: pct(planned) }} />
      {target !== null && planned > target && <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: pct(target) }} />}
    </span>
  );
}

function Dot({ color }: { color: string | null }) {
  return (
    <span
      className={`size-2.5 shrink-0 rounded-full ${color ? "" : "border border-faint"}`}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}

function FixedCategoryRow({ row, closed, href }: { row: FixedRow; closed: boolean; href: string }) {
  return (
    <li>
      <Link href={href} className={`${ROW_GRID} rounded-md py-1 pr-2 pl-6 hover:bg-sunken`}>
        <span className="flex min-w-0 items-center gap-2">
          <Dot color={row.color} />
          <span className={`sm:truncate ${row.categoryId ? "" : "text-muted-foreground italic"}`}>{row.name}</span>
        </span>
        <AmountBar actual={row.actual} expected={row.planned} />
        <span className="text-right whitespace-nowrap tabular-nums">
          {formatBRL(row.actual)}
          <span className="text-muted-foreground"> de {formatBRL(row.planned)}</span>
        </span>
        <span className={`${STATUS_CELL} text-muted-foreground`}>
          {groupStatus(row.actual, row.planned, closed, "pago")}
        </span>
      </Link>
    </li>
  );
}

function CategoryRow({ row, href }: { row: BudgetRow<BudgetCap>; href: string }) {
  const cap = row.cap;
  return (
    <li>
      <Link href={href} className={`${ROW_GRID} rounded-md py-1 pr-2 pl-6 hover:bg-sunken`}>
        <span className="flex min-w-0 items-center gap-2">
          <Dot color={row.color} />
          <span className="sm:truncate">{row.name}</span>
        </span>
        {cap ? <CapBar cap={cap} /> : <AmountBar actual={row.actual} expected={row.average} muted />}
        <span className="text-right whitespace-nowrap tabular-nums">
          {formatBRL(row.actual)}
          <span className="text-muted-foreground"> {cap ? `de ${formatBRL(cap.value.amount)}` : `média ${formatBRL(row.average)}`}</span>
        </span>
        <span
          className={`${STATUS_CELL} ${cap ? TONE[cap.progress.status].text : "text-muted-foreground"}`}
        >
          {cap ? capStatus(cap.progress) : "sem teto"}
        </span>
      </Link>
    </li>
  );
}

/** Real against expected; the expected mark shows when the real passes it. */
function AmountBar({ actual, expected, muted = false }: { actual: number; expected: number; muted?: boolean }) {
  const scale = Math.max(expected, actual, 1);
  const pct = (v: number) => `${(Math.max(v, 0) / scale) * 100}%`;
  const over = expected > 0 && actual > expected;
  return (
    <span className={`relative h-2 overflow-hidden rounded-full bg-muted ${BAR_CELL}`}>
      <span
        className={`absolute inset-y-0 left-0 ${over && !muted ? "bg-negative-strong" : muted ? "bg-bar-muted" : "bg-bar"}`}
        style={{ width: pct(actual) }}
      />
      {over && <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: pct(expected) }} />}
    </span>
  );
}

/** Spent and still committed against the cap; the cap is marked when spending passes it. */
function CapBar({ cap }: { cap: BudgetCap }) {
  const { actual, committed, status } = cap.progress;
  const amount = cap.value.amount;
  const scale = Math.max(amount, actual + committed, 1);
  const pct = (v: number) => `${(v / scale) * 100}%`;
  const tone = TONE[status];
  return (
    <span
      className={`relative h-2 overflow-hidden rounded-full bg-muted ${BAR_CELL}`}
      title={committed > 0 ? `inclui ${formatBRL(committed)} de parcelas ainda previstas` : undefined}
    >
      <span className={`absolute inset-y-0 left-0 ${tone.bar}`} style={{ width: pct(actual) }} />
      {committed > 0 && <span className={`absolute inset-y-0 ${tone.bar} opacity-35`} style={{ left: pct(actual), width: pct(committed) }} />}
      {scale > amount && <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: pct(amount) }} />}
    </span>
  );
}
