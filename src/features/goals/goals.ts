import { monthRange, monthsBetween, shiftYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";

export type ProgressMode = "target_date" | "monthly";
export type GoalState = "active" | "ready" | "archived";

/**
 * A goal's state, never stored: archived when archived; ready to spend when saved reaches the
 * target, or when it was once reached and isn't set to go back to active on a dip; else active.
 */
export function goalState(goal: {
  saved: number;
  targetAmount: number;
  reachedAt: Date | null;
  reactivateOnDip: boolean;
  archivedAt: Date | null;
}): GoalState {
  if (goal.archivedAt) return "archived";
  if (goal.saved >= goal.targetAmount) return "ready";
  if (goal.reachedAt && !goal.reactivateOnDip) return "ready";
  return "active";
}

export type GoalPace = {
  /** What to set aside this month (cents). */
  ask: number;
  /** Months from this one to the final date, both included; null in monthly mode. */
  monthsLeft: number | null;
  /** When it gets to the target: the final date, or at the monthly contribution's pace; null when it never does. */
  arrival: YearMonth | null;
};

/**
 * What a goal asks in `month`, from what it had when the month started (so depositing doesn't
 * shrink the month's own amount). Target date: what's missing over the months left, all of it once
 * past the date. Monthly: the contribution the owner set, never more than what's missing.
 */
export function goalPace(
  goal: { progressMode: ProgressMode; targetAmount: number; targetMonth: YearMonth | null; monthlyAmount: number | null },
  savedAtMonthStart: number,
  month: YearMonth,
): GoalPace {
  const missing = Math.max(0, goal.targetAmount - savedAtMonthStart);
  if (goal.progressMode === "target_date" && goal.targetMonth) {
    const monthsLeft = Math.max(0, monthsBetween(month, goal.targetMonth) + 1);
    const ask = monthsLeft > 0 ? Math.ceil(missing / monthsLeft) : missing;
    return { ask, monthsLeft, arrival: goal.targetMonth };
  }
  const monthly = goal.monthlyAmount ?? 0;
  if (missing === 0) return { ask: 0, monthsLeft: null, arrival: month };
  if (monthly <= 0) return { ask: 0, monthsLeft: null, arrival: null };
  return { ask: Math.min(monthly, missing), monthsLeft: null, arrival: shiftYearMonth(month, Math.ceil(missing / monthly) - 1) };
}

export type Allocation = { investmentId: string; amount: number | null };

/** What a goal has: the real balance of each whole holding, the fixed amount of each part. */
export function goalSaved(allocations: readonly Allocation[], balances: ReadonlyMap<string, number>): number {
  return allocations.reduce((sum, a) => sum + (a.amount ?? balances.get(a.investmentId) ?? 0), 0);
}

export type Movement = { investmentExternalId: string; date: IsoDate; type: string | null; amount: number };

/**
 * Net deposits into each goal's whole holdings: buys minus sells. Income paid out (FII dividends)
 * and taxes are not deposits; yield shows only in the balance.
 */
export function netDeposits(movements: readonly Movement[], goalOf: ReadonlyMap<string, string>): Map<string, number> {
  const totals = new Map<string, number>();
  for (const m of movements) {
    const sign = m.type === "BUY" ? 1 : m.type === "SELL" ? -1 : 0;
    const goalId = goalOf.get(m.investmentExternalId);
    if (sign === 0 || !goalId) continue;
    totals.set(goalId, (totals.get(goalId) ?? 0) + sign * m.amount);
  }
  return totals;
}

export type PaidSpending = {
  transactionId: string;
  date: IsoDate;
  /** Positive cents: the owner's part of the expense. */
  amount: number;
  /** Cents marked withdrawn by hand. */
  withdrawn: number;
};

/**
 * What is still to withdraw from the goal's holdings for each expense it paid: the expense less
 * what was marked by hand, less the sells of its whole holdings dated on or after it. Each sell
 * covers one expense at most once; the oldest expenses take the sells first.
 */
export function toWithdraw(
  spending: readonly PaidSpending[],
  sells: readonly { date: IsoDate; amount: number }[],
): { byTransaction: Map<string, number>; total: number } {
  const left = [...sells].sort((a, b) => a.date.localeCompare(b.date)).map((s) => ({ ...s }));
  const byTransaction = new Map<string, number>();
  let total = 0;
  for (const s of [...spending].sort((a, b) => a.date.localeCompare(b.date) || a.transactionId.localeCompare(b.transactionId))) {
    let pending = Math.max(0, s.amount - s.withdrawn);
    for (const sell of left) {
      if (pending === 0) break;
      if (sell.date < s.date || sell.amount === 0) continue;
      const take = Math.min(pending, sell.amount);
      sell.amount -= take;
      pending -= take;
    }
    byTransaction.set(s.transactionId, pending);
    total += pending;
  }
  return { byTransaction, total };
}

/**
 * The part to lower when a goal made only of parts pays an expense: the smallest one that covers
 * it, else the largest (which goes down to zero). Null when the goal has no part with money.
 */
export function pickPartReduction<T extends { id: string; amount: number }>(parts: readonly T[], spend: number): { part: T; reduce: number } | null {
  const withMoney = parts.filter((p) => p.amount > 0);
  if (withMoney.length === 0) return null;
  const covering = withMoney.filter((p) => p.amount >= spend).sort((a, b) => a.amount - b.amount);
  const part = covering[0] ?? [...withMoney].sort((a, b) => b.amount - a.amount)[0]!;
  return { part, reduce: Math.min(spend, part.amount) };
}

/** Whether a holding's parts fit in its balance once `amount` is set on one of them. */
export function partsFit(balance: number, otherParts: readonly number[], amount: number): boolean {
  return otherParts.reduce((sum, p) => sum + p, 0) + amount <= balance;
}

export type HistoryInput = {
  /** Whole holdings by Pluggy id. */
  whole: readonly string[];
  movements: readonly Movement[];
  /** Daily balances of the whole holdings. */
  snapshots: readonly { investmentExternalId: string; date: IsoDate; balance: number }[];
  /** Parts: their amount, from the month they were created. */
  parts: readonly { amount: number; since: YearMonth }[];
  /** What the goal has today, the value of the current month. */
  saved: number;
};

/**
 * What the goal had at the end of each month, from its first deposit (at most `maxMonths` back) to
 * `current`: a whole holding counts its last snapshot of the month, or before the snapshots
 * started, its buys less sells up to then; a part counts from its month on. The current month is
 * today's figure.
 */
export function goalHistory(input: HistoryInput, current: YearMonth, maxMonths = 24): { month: YearMonth; saved: number }[] {
  const firsts = [
    ...input.movements.filter((m) => input.whole.includes(m.investmentExternalId) && m.type === "BUY").map((m) => m.date.slice(0, 7)),
    ...input.parts.map((p) => p.since),
  ];
  if (firsts.length === 0) return [{ month: current, saved: input.saved }];
  const earliest = shiftYearMonth(current, 1 - maxMonths);
  let start = firsts.reduce((a, b) => (a < b ? a : b));
  if (start < earliest) start = earliest;
  const out: { month: YearMonth; saved: number }[] = [];
  for (let m = start; m < current; m = shiftYearMonth(m, 1)) {
    const end = monthRange(m).end;
    let total = 0;
    for (const id of input.whole) {
      const snap = input.snapshots
        .filter((s) => s.investmentExternalId === id && s.date < end)
        .reduce<{ date: IsoDate; balance: number } | null>((last, s) => (last === null || s.date > last.date ? s : last), null);
      if (snap) total += snap.balance;
      else
        total += input.movements
          .filter((mv) => mv.investmentExternalId === id && mv.date < end)
          .reduce((sum, mv) => sum + (mv.type === "BUY" ? mv.amount : mv.type === "SELL" ? -mv.amount : 0), 0);
    }
    total += input.parts.filter((p) => p.since <= m).reduce((sum, p) => sum + p.amount, 0);
    out.push({ month: m, saved: Math.max(0, total) });
  }
  out.push({ month: current, saved: input.saved });
  return out;
}

/** Furthest month the chart draws the path to. */
const MAX_PATH_MONTHS = 60;

/**
 * The chart's points: what the goal had each month, then a straight path from today's figure to
 * the target at `end` (the final date or the expected arrival). No path when there's no end ahead.
 */
export function chartSeries(
  history: readonly { month: YearMonth; saved: number }[],
  current: YearMonth,
  end: YearMonth | null,
  target: number,
): { month: YearMonth; saved: number | null; plan: number | null }[] {
  const points: { month: YearMonth; saved: number | null; plan: number | null }[] = history.map((h) => ({
    month: h.month,
    saved: h.saved,
    plan: h.month === current && end && end > current ? h.saved : null,
  }));
  if (!end || end <= current) return points;
  const last = end < shiftYearMonth(current, MAX_PATH_MONTHS) ? end : shiftYearMonth(current, MAX_PATH_MONTHS);
  const now = history.at(-1)?.saved ?? 0;
  const span = monthsBetween(current, end);
  for (let m = shiftYearMonth(current, 1); m <= last; m = shiftYearMonth(m, 1)) {
    points.push({ month: m, saved: null, plan: Math.round(now + ((target - now) * monthsBetween(current, m)) / span) });
  }
  return points;
}

/** How many months a monthly goal's split bar shows. */
export const PROGRESS_MONTHS = 6;

/**
 * The months of a monthly goal's split bar: this month and the next ones up to the arrival, filled back with past
 * months when it arrives sooner, `PROGRESS_MONTHS` in all. A past month fills by how much the goal grew
 * in it (yield included) over the contribution; this month by its deposits over what it asks; the
 * months ahead are empty. Fills go from 0 to 1.
 */
export function goalMonths(
  goal: { monthlyAmount: number | null; history: readonly { month: YearMonth; saved: number }[]; savedThisMonth: number; pace: GoalPace },
  current: YearMonth,
): { month: YearMonth; fill: number; current: boolean }[] {
  const ahead = goal.pace.arrival ? Math.min(PROGRESS_MONTHS - 1, Math.max(0, monthsBetween(current, goal.pace.arrival))) : PROGRESS_MONTHS - 1;
  const first = shiftYearMonth(current, ahead - (PROGRESS_MONTHS - 1));
  const savedAt = new Map(goal.history.map((h) => [h.month, h.saved]));
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const monthly = goal.monthlyAmount ?? 0;
  return Array.from({ length: PROGRESS_MONTHS }, (_, i) => {
    const month = shiftYearMonth(first, i);
    if (month > current) return { month, fill: 0, current: false };
    if (month === current) return { month, fill: goal.pace.ask > 0 ? clamp(goal.savedThisMonth / goal.pace.ask) : 1, current: true };
    const grew = (savedAt.get(month) ?? 0) - (savedAt.get(shiftYearMonth(month, -1)) ?? 0);
    return { month, fill: monthly > 0 ? clamp(grew / monthly) : 0, current: false };
  });
}
