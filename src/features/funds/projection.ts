import { allocateFunds } from "@/features/budget/capacity";
import { shiftYearMonth, type YearMonth } from "@/lib/dates";
import { fundMonthly, type FundInput } from "./funds";

export type ProjectedFund = FundInput & { id: string };

export type ProjectedMonth = {
  month: YearMonth;
  capacity: number;
  /** What each fund gets, by id. */
  allocation: Map<string, number>;
  /** What each fund asked (its pace), by id. */
  asks: Map<string, number>;
  /** Capacity no fund took. */
  slack: number;
  /** Each fund's balance at the month's end, by id. */
  balances: Map<string, number>;
};

export type Projection = {
  months: ProjectedMonth[];
  /** First month a fund with a target holds it; null when it doesn't get there in the months given (or has no target). */
  arrival: Map<string, YearMonth | null>;
};

/**
 * The funds month by month: each month's capacity is split in the funds' order (see
 * `allocateFunds`), each fund asking its pace from where it stands (a deadline fund recalculates
 * from its projected balance). The first month may already have deposits (`contributed`): a fund
 * takes the larger of its share and what went in. A fund already at its target arrives in the
 * first month.
 */
export function projectFunds(funds: readonly ProjectedFund[], months: readonly { month: YearMonth; capacity: number }[]): Projection {
  let state = funds.map((f) => ({ ...f }));
  const arrival = new Map<string, YearMonth | null>(funds.map((f) => [f.id, null]));
  const out: ProjectedMonth[] = [];

  for (const { month, capacity } of months) {
    const asks = new Map(state.map((f) => [f.id, fundMonthly(f, month).amount]));
    const { byFund, slack } = allocateFunds(
      capacity,
      state.map((f) => ({ id: f.id, asks: asks.get(f.id)! })),
    );
    state = state.map((f) => {
      const start = f.balance - f.contributed;
      return { ...f, balance: start + Math.max(f.contributed, byFund.get(f.id) ?? 0), contributed: 0 };
    });
    for (const f of state) {
      if (arrival.get(f.id) === null && f.targetAmount !== null && f.balance >= f.targetAmount) arrival.set(f.id, month);
    }
    out.push({ month, capacity, allocation: byFund, asks, slack, balances: new Map(state.map((f) => [f.id, f.balance])) });
  }
  return { months: out, arrival };
}

/**
 * Stretches a list of month capacities to `count` months with `steady` (a typical month: salary
 * only, no 13th or vacation pay, the installments that end within the list gone). Beyond the
 * months known in detail it is the best guess, and a conservative one: it leaves out future 13ths.
 */
export function extendCapacities(
  months: readonly { month: YearMonth; capacity: number }[],
  count: number,
  steady: number,
): { month: YearMonth; capacity: number }[] {
  if (months.length === 0) return [];
  const out = months.slice(0, count);
  while (out.length < count) out.push({ month: shiftYearMonth(out.at(-1)!.month, 1), capacity: steady });
  return out;
}

/** Upper bound of the search for how much less to spend each month (cents): R$ 20 mil. */
const MAX_CUT = 2_000_000;
/** Precision of that search: R$ 10. */
const CUT_STEP = 1000;

/**
 * How much more capacity each month (i.e. how much less day-to-day spending) a deadline fund
 * needs to reach its target by its deadline, rounded up to R$ 10. 0 when it already gets there;
 * null for a fund without a deadline, or when no cut within reach does it. `months` must reach the
 * deadline.
 */
export function fundLever(funds: readonly ProjectedFund[], months: readonly { month: YearMonth; capacity: number }[], fundId: string): number | null {
  const fund = funds.find((f) => f.id === fundId);
  if (!fund || fund.targetMonth === null || fund.targetAmount === null) return null;
  const deadline = fund.targetMonth;
  const onTime = (extra: number) => {
    const arrival = projectFunds(
      funds,
      months.map((m) => ({ ...m, capacity: m.capacity + extra })),
    ).arrival.get(fundId);
    return arrival != null && arrival <= deadline;
  };
  if (onTime(0)) return 0;
  if (!onTime(MAX_CUT)) return null;
  let low = 0;
  let high = MAX_CUT;
  while (high - low > CUT_STEP) {
    const mid = Math.floor((low + high) / 2 / CUT_STEP) * CUT_STEP;
    if (mid <= low) break;
    if (onTime(mid)) high = mid;
    else low = mid;
  }
  return high;
}
