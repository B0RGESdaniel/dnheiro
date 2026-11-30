import { monthsBetween, shiftYearMonth, type YearMonth } from "@/lib/dates";

/** How a fund's monthly amount comes about, from what its target says. */
export type FundRule =
  /** Target and deadline: what's missing over the months left. */
  | "deadline"
  /** Target only (Emergência): the fund's monthly amount while below the target. */
  | "target"
  /** No target (Investimentos): the fund's monthly amount. */
  | "open";

export type FundStatus = "reached" | "overdue" | "active";

export type FundMonthly = {
  rule: FundRule;
  /** What to set aside this month (cents). */
  amount: number;
  /** Months from this one to the deadline, both included; null without a deadline. */
  monthsLeft: number | null;
  status: FundStatus;
};

export type FundInput = {
  targetAmount: number | null;
  targetMonth: YearMonth | null;
  /** Cents a month, for a fund without a deadline. */
  monthlyAmount: number;
  /** What is in the fund now (cents). */
  balance: number;
  /** Net deposits this month, already inside the balance: the pace is set on the month's start. */
  contributed: number;
};

/**
 * A fund's monthly amount. A deadline fund recalculates every month from what was in it when the
 * month started, so depositing doesn't shrink the month's own amount; past the deadline it asks
 * for all that is missing. The others ask their
 * monthly amount; a target-only fund stops asking once reached and asks again if it is drawn
 * below the target.
 */
export function fundMonthly(fund: FundInput, month: YearMonth): FundMonthly {
  if (fund.targetAmount === null) {
    return { rule: "open", amount: fund.monthlyAmount, monthsLeft: null, status: "active" };
  }
  if (fund.targetMonth === null) {
    if (fund.balance >= fund.targetAmount) return { rule: "target", amount: 0, monthsLeft: null, status: "reached" };
    return { rule: "target", amount: fund.monthlyAmount, monthsLeft: null, status: "active" };
  }
  const start = fund.balance - fund.contributed;
  const missing = Math.max(0, fund.targetAmount - start);
  const monthsLeft = Math.max(0, monthsBetween(month, fund.targetMonth) + 1);
  const status: FundStatus = missing === 0 ? "reached" : monthsLeft === 0 ? "overdue" : "active";
  // Past the deadline without the target: it keeps asking for all that's missing.
  const amount = status === "active" ? Math.ceil(missing / monthsLeft) : missing;
  return { rule: "deadline", amount, monthsLeft, status };
}

/**
 * What a fund takes from the month's money: the larger of what it asks and what was deposited,
 * as the fixed items do; once the month is over, only what was deposited.
 */
export function fundCounted(input: { asked: number; deposited: number; past: boolean }): number {
  const deposited = Math.max(0, input.deposited);
  return input.past ? deposited : Math.max(input.asked, deposited);
}

/** What is in each fund: the whole balance of every holding that belongs to it. */
export function fundBalances(holdings: readonly { fundId: string | null; balance: number }[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const h of holdings) if (h.fundId) totals.set(h.fundId, (totals.get(h.fundId) ?? 0) + h.balance);
  return totals;
}

/**
 * Net deposits into each fund in a month: buys minus sells of its holdings. Income paid out
 * (FII dividends) and taxes are not deposits; yield shows only in the balance.
 */
export function fundContributions(
  movements: readonly { investmentExternalId: string; type: string | null; amount: number }[],
  fundOf: ReadonlyMap<string, string | null>,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const m of movements) {
    const sign = m.type === "BUY" ? 1 : m.type === "SELL" ? -1 : 0;
    const fundId = fundOf.get(m.investmentExternalId);
    if (sign === 0 || !fundId) continue;
    totals.set(fundId, (totals.get(fundId) ?? 0) + sign * m.amount);
  }
  return totals;
}

/** Holdings to ask about: still holding money and their fund never confirmed (or none at all). */
export function unconfirmedHoldings<T extends { balance: number; fundId: string | null; fundConfirmedAt: Date | null }>(
  holdings: readonly T[],
): T[] {
  return holdings.filter((h) => h.balance > 0 && (h.fundId === null || h.fundConfirmedAt === null));
}

/**
 * A fund's monthly amount in a month from `current` on. The months in between are taken as
 * deposited as planned (or what was already deposited this month, if more), so a deadline fund
 * keeps its pace instead of asking for the whole gap again; a target-only fund that gets there
 * stops asking.
 */
export function projectedFundMonthly(fund: FundInput, current: YearMonth, month: YearMonth): FundMonthly {
  let state = fund;
  for (let m = current; m < month; m = shiftYearMonth(m, 1)) {
    const { amount } = fundMonthly(state, m);
    const start = state.balance - state.contributed;
    state = { ...state, balance: start + Math.max(state.contributed, amount), contributed: 0 };
  }
  return fundMonthly(state, month);
}

export type FundEarnings = {
  /** Balance − amount invested, when every holding reports what was invested (fixed income); else null. */
  earned: number | null;
  /** Dividends and interest paid out by its holdings in the period given. */
  income: number;
};

/** What each fund's holdings earned: stocks and FIIs have no invested amount, so only their payouts tell. */
export function fundEarnings(
  holdings: readonly { fundId: string | null; externalId: string; balance: number; investedAmount: number | null }[],
  incomeByHolding: ReadonlyMap<string, number>,
): Map<string, FundEarnings> {
  const out = new Map<string, FundEarnings>();
  for (const h of holdings) {
    if (!h.fundId || h.balance <= 0) continue;
    const fund = out.get(h.fundId) ?? { earned: 0, income: 0 };
    fund.earned = fund.earned === null || h.investedAmount === null ? null : fund.earned + h.balance - h.investedAmount;
    fund.income += incomeByHolding.get(h.externalId) ?? 0;
    out.set(h.fundId, fund);
  }
  return out;
}
