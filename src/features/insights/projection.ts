import { upcomingCycles } from "@/features/bills/cycles";
import { expectedDate, periodOf, type Period, type Schedule } from "@/features/recurring/schedule";
import { addDays, monthRange, shiftYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";

/**
 * Projeções: estimates, always labeled as such, never stored, never in the budget (PRODUCT.md).
 * Income and variable spending come from the last closed months; commitments (recurring items,
 * installments, card bills) from what is already known. The current month counts what happened
 * and estimates only the rest.
 */

export const ESTIMATE_MONTHS = 3;

export const average = (values: readonly number[]): number | null =>
  values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length);

/** The middle value (the mean of the two middle ones); null when empty. A one-off month doesn't move it. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2);
}

const daysIn = (month: YearMonth) => Number(addDays(monthRange(month).end, -1).slice(8, 10));
const dayOn = (month: YearMonth, day: number): IsoDate => `${month}-${String(Math.min(day, daysIn(month))).padStart(2, "0")}`;

/** The day income usually arrives: per month, the day of its biggest income; then the median of those. */
export function usualIncomeDay(rows: readonly { date: IsoDate; amount: number }[]): number | null {
  const biggest = new Map<YearMonth, { day: number; amount: number }>();
  for (const r of rows) {
    const month = r.date.slice(0, 7);
    const seen = biggest.get(month);
    if (!seen || r.amount > seen.amount) biggest.set(month, { day: Number(r.date.slice(8, 10)), amount: r.amount });
  }
  const days = [...biggest.values()].map((b) => b.day).sort((a, b) => a - b);
  return days.length === 0 ? null : days[Math.floor((days.length - 1) / 2)]!;
}

/**
 * What is left of an estimate in the current month: the share of the days still ahead, never more
 * than what the month hasn't reached yet.
 */
export function restOfMonth(estimate: number, soFar: number, today: IsoDate): number {
  const days = daysIn(today.slice(0, 7));
  const ahead = days - Number(today.slice(8, 10));
  return Math.max(0, Math.min(Math.round((estimate * ahead) / days), estimate - soFar));
}

export type CommitRecurring = Schedule & {
  expectedAmount: number;
  categoryId: string | null;
  /** Periods already paid or skipped. */
  settledPeriods: ReadonlySet<Period>;
};

export type CommitPlan = { categoryId: string | null; amount: number; description: string; upcoming: readonly { date: IsoDate }[] };

export type MonthCommitments = {
  month: YearMonth;
  recurring: number;
  installments: number;
  /** Both, by category (null = none). */
  byCategory: Map<string | null, number>;
};

/**
 * The known commitments of each month, on the accrual basis: recurring items expected in it and
 * not paid or skipped yet, and the installments dated in it and not seen yet. In the current month
 * that is what is still to come.
 */
export function commitmentsByMonth(input: { months: readonly YearMonth[]; recurring: readonly CommitRecurring[]; plans: readonly CommitPlan[] }): MonthCommitments[] {
  const out = new Map(input.months.map((month) => [month, { month, recurring: 0, installments: 0, byCategory: new Map<string | null, number>() }]));
  const add = (m: MonthCommitments, key: "recurring" | "installments", categoryId: string | null, amount: number) => {
    m[key] += amount;
    m.byCategory.set(categoryId, (m.byCategory.get(categoryId) ?? 0) + amount);
  };
  for (const item of input.recurring) {
    for (const m of out.values()) {
      if (item.cadence === "yearly" && Number(m.month.slice(5, 7)) !== (item.month ?? 1)) continue;
      const period = periodOf(item.cadence, `${m.month}-01`);
      const expected = expectedDate(item, period);
      if (item.endedAt && expected > item.endedAt) continue;
      if (expected < addDays(item.startDate, -item.windowDays)) continue;
      if (item.settledPeriods.has(period)) continue;
      add(m, "recurring", item.categoryId, item.expectedAmount);
    }
  }
  for (const plan of input.plans) {
    for (const u of plan.upcoming) {
      const m = out.get(u.date.slice(0, 7));
      if (m) add(m, "installments", plan.categoryId, plan.amount);
    }
  }
  return [...out.values()];
}

/** When installment purchases end: from the month after each one's last installment, its amount is free. */
export function freedByMonth(plans: readonly CommitPlan[], months: readonly YearMonth[]): { month: YearMonth; amount: number; names: string[] }[] {
  const freed = new Map<YearMonth, { month: YearMonth; amount: number; names: string[] }>();
  for (const plan of plans) {
    const last = plan.upcoming.at(-1)?.date.slice(0, 7);
    if (!last) continue;
    const month = shiftYearMonth(last, 1);
    if (!months.includes(month)) continue;
    const f = freed.get(month) ?? { month, amount: 0, names: [] };
    f.amount += plan.amount;
    f.names.push(plan.description);
    freed.set(month, f);
  }
  return [...freed.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export type GoalPlan = {
  /** What it still asks this month (cents). */
  remainingThisMonth: number;
  /** What it asks in a month, given what it has when that month starts. */
  askIn: (saved: number, month: YearMonth) => number;
  saved: number;
};

/**
 * What the active goals ask month by month (index 0 = the current month's remainder), assuming
 * each month's ask is met, so a goal stops asking once it gets to its target.
 */
export function goalAsks(goals: readonly GoalPlan[], months: readonly YearMonth[]): number[] {
  const asks = months.map(() => 0);
  for (const g of goals) {
    let saved = g.saved + g.remainingThisMonth;
    asks[0]! += g.remainingThisMonth;
    for (let i = 1; i < months.length; i++) {
      const ask = g.askIn(saved, months[i]!);
      asks[i]! += ask;
      saved += ask;
    }
  }
  return asks;
}

export type CashEvent = { date: IsoDate; amount: number };

export type BalanceCard = { closingDay: number; dueDay: number; expectedClose: IsoDate | null; share: number };

export type BalanceInput = {
  today: IsoDate;
  /** Inclusive. */
  end: IsoDate;
  /** Checking accounts today (cents). */
  balance: number;
  /** Known outflows on the cash basis (negative): bills on their due dates, recurring items paid from checking. */
  known: readonly CashEvent[];
  /** Null when there is no income history: no income is added. */
  income: { monthly: number; day: number; receivedThisMonth: number } | null;
  /** Null without history: no variable spending is added. */
  variable: { monthly: number; spentThisMonth: number; debitShare: number; cards: readonly BalanceCard[] } | null;
  /** The goals' asks per month from the current one, leaving checking on the income day. */
  goals: readonly number[];
};

export type BalancePoint = { date: IsoDate; balance: number };
export type MonthLow = { month: YearMonth; date: IsoDate; balance: number };

/**
 * The checking balance day by day as an estimated scenario: known outflows, income on its usual
 * day, variable spending spread over the days (the debit share leaves at once, the card share in
 * the bill it falls in, on its due date) and the goals' asks. Read by each month's lowest point.
 */
export function projectBalance(input: BalanceInput): { points: BalancePoint[]; lows: MonthLow[] } {
  const { today, end } = input;
  const flows = new Map<IsoDate, number>();
  const put = (date: IsoDate, amount: number) => {
    if (date < today || date > end || amount === 0) return;
    flows.set(date, (flows.get(date) ?? 0) + amount);
  };
  for (const e of input.known) put(e.date < today ? today : e.date, e.amount);

  const current = today.slice(0, 7);
  const months: YearMonth[] = [];
  for (let m = current; m <= end.slice(0, 7); m = shiftYearMonth(m, 1)) months.push(m);
  const later = (date: IsoDate) => (date < today ? today : date);

  months.forEach((month, i) => {
    if (input.income) {
      const { monthly, day, receivedThisMonth } = input.income;
      put(later(dayOn(month, day)), i === 0 ? Math.max(0, monthly - receivedThisMonth) : monthly);
      put(later(dayOn(month, day)), -(input.goals[i] ?? 0));
    }
  });

  if (input.variable) {
    const { monthly, spentThisMonth, debitShare, cards } = input.variable;
    const cycles = cards.map((c) => ({ share: c.share, cycles: upcomingCycles(c, today, end) }));
    for (const month of months) {
      const first = month === current ? addDays(today, 1) : `${month}-01`;
      const last = dayOn(month, 31);
      if (first > last) continue;
      const total = month === current ? restOfMonth(monthly, spentThisMonth, today) : monthly;
      const days = Number(last.slice(8, 10)) - Number(first.slice(8, 10)) + 1;
      for (let d = first; d <= last; d = addDays(d, 1)) {
        const daily = total / days;
        put(d, -Math.round(daily * debitShare));
        for (const card of cycles) {
          // A purchase belongs to the first bill closing on or after it, paid on that bill's due date.
          const cycle = card.cycles.find((c) => d <= c.close);
          if (cycle) put(cycle.due, -Math.round(daily * (1 - debitShare) * card.share));
        }
      }
    }
  }

  const points: BalancePoint[] = [];
  const lows = new Map<YearMonth, MonthLow>();
  let balance = input.balance;
  for (let d = today; d <= end; d = addDays(d, 1)) {
    balance += flows.get(d) ?? 0;
    points.push({ date: d, balance });
    const month = d.slice(0, 7);
    const low = lows.get(month);
    if (!low || balance < low.balance) lows.set(month, { month, date: d, balance });
  }
  return { points, lows: [...lows.values()] };
}

export type CapacityRow = { month: YearMonth; capacity: number; need: number };

/**
 * The one "what is left after the usual spending" scenario, month by month: income − variable
 * spending − the commitments outside excluded categories, against what the goals ask. Viabilidade
 * das metas reads every month; Planejamento's insight reads the first.
 */
export function capacityByMonth(input: {
  income: number;
  variable: number;
  commitments: readonly MonthCommitments[];
  excluded: ReadonlySet<string>;
  /** Aligned with `commitments`. */
  goals: readonly number[];
}): CapacityRow[] {
  return input.commitments.map((c, i) => {
    let counted = 0;
    for (const [id, amount] of c.byCategory) if (!(id && input.excluded.has(id))) counted += amount;
    return { month: c.month, capacity: input.income - input.variable - counted, need: input.goals[i] ?? 0 };
  });
}

export type MonthPlan = {
  month: YearMonth;
  income: number;
  /** The budgets, plus commitments where they go past their category's budget or have none. */
  planned: number;
  budgets: number;
  /** What the commitments add beyond the budgets. */
  beyondBudget: number;
  /** Categories whose commitments exceed their budget or have none (null = no category). */
  over: { categoryId: string | null; budget: number | null; commitments: number }[];
  goals: number;
  /** income − planned − goals: negative when the plan doesn't fit. */
  left: number;
};

/**
 * A month's plan: income − planned spending − the goals' asks. Planned spending per category is
 * max(budget, its commitments): commitments already inside a budget are not added again, and those
 * outside or beyond it are not lost. Excluded categories stay out.
 */
export function planMonth(input: {
  month: YearMonth;
  income: number;
  budgets: ReadonlyMap<string, number>;
  commitments: ReadonlyMap<string | null, number>;
  excluded: ReadonlySet<string>;
  goals: number;
}): MonthPlan {
  let budgets = 0;
  let beyondBudget = 0;
  const over: MonthPlan["over"] = [];
  for (const [id, amount] of input.budgets) if (!input.excluded.has(id)) budgets += amount;
  for (const [categoryId, commitments] of input.commitments) {
    if (categoryId && input.excluded.has(categoryId)) continue;
    const budget = categoryId ? (input.budgets.get(categoryId) ?? null) : null;
    if (budget !== null && commitments <= budget) continue;
    beyondBudget += commitments - (budget ?? 0);
    over.push({ categoryId, budget, commitments });
  }
  over.sort((a, b) => b.commitments - (b.budget ?? 0) - (a.commitments - (a.budget ?? 0)));
  const planned = budgets + beyondBudget;
  return { month: input.month, income: input.income, planned, budgets, beyondBudget, over, goals: input.goals, left: input.income - planned - input.goals };
}

export type PlanGap = {
  categoryId: string | null;
  budgeted: boolean;
  planned: number;
  usual: number;
  /** The usual is on the same side of the plan in at least two of the basis months: not one month's accident. */
  steady: boolean;
};

/**
 * The plan against the usual: per category, what the plan counts (max of budget and commitments)
 * and what usually happens (the median of the months' variable spending plus the month's
 * commitments). Only the categories where the two differ; excluded ones stay out.
 */
export function planVsUsual(input: {
  budgets: ReadonlyMap<string, number>;
  commitments: ReadonlyMap<string | null, number>;
  /** Variable spending by category, one map per basis month. */
  variable: readonly ReadonlyMap<string | null, number>[];
  excluded: ReadonlySet<string>;
}): PlanGap[] {
  const ids = new Set<string | null>([...input.budgets.keys(), ...input.commitments.keys(), ...input.variable.flatMap((m) => [...m.keys()])]);
  const out: PlanGap[] = [];
  for (const id of ids) {
    if (id && input.excluded.has(id)) continue;
    const commitments = input.commitments.get(id) ?? 0;
    const budget = id ? input.budgets.get(id) : undefined;
    const planned = Math.max(budget ?? 0, commitments);
    const months = input.variable.map((m) => Math.max(0, m.get(id) ?? 0) + commitments);
    const usual = median(months) ?? commitments;
    if (planned === usual) continue;
    const side = months.filter((v) => Math.sign(v - planned) === Math.sign(usual - planned)).length;
    out.push({ categoryId: id, budgeted: budget !== undefined, planned, usual, steady: side >= 2 });
  }
  return out;
}

const lowest = (points: readonly BalancePoint[]) => points.reduce((min, p) => Math.min(min, p.balance), Infinity);

/**
 * How much less variable spending per month (in R$ 10 steps) keeps the scenario from going below
 * zero: 0 when it never does, null when it does even with no variable spending at all.
 */
export function balanceCut(input: BalanceInput): number | null {
  const v = input.variable;
  const at = (cut: number) => lowest(projectBalance({ ...input, variable: v && { ...v, monthly: Math.max(0, v.monthly - cut) } }).points);
  if (at(0) >= 0) return 0;
  if (!v || at(v.monthly) < 0) return null;
  let lo = 0;
  let hi = Math.ceil(v.monthly / 1000);
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (at(mid * 1000) >= 0) hi = mid;
    else lo = mid;
  }
  return hi * 1000;
}
