import "server-only";
import { asc, desc, gte, isNotNull, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { investmentMovements, investments, reserves } from "@/db/schema";
import { currentYearMonth, monthRange, shiftYearMonth, todayInSaoPaulo, type IsoDate, type YearMonth } from "@/lib/dates";
import {
  arrivalAtPace,
  fundBalances,
  fundContributions,
  fundCounted,
  fundMonthly,
  PACE_MONTHS,
  projectedFundMonthly,
  unconfirmedHoldings,
  type FundMonthly,
} from "./funds";

export type FundOption = { id: string; name: string; color: string };

export type PendingHolding = {
  id: string;
  name: string;
  institution: string | null;
  balance: number;
  fundId: string | null;
  firstSeen: IsoDate;
};

/** Funds to pick from, the default (Investimentos) first. */
export async function listFundOptions(): Promise<FundOption[]> {
  return db
    .select({ id: reserves.id, name: reserves.name, color: reserves.color })
    .from(reserves)
    .orderBy(desc(reserves.isDefault), asc(reserves.name));
}

/** Holdings whose fund was never confirmed, and the funds to put them in (the default first). */
export async function listPendingHoldings(): Promise<{ holdings: PendingHolding[]; funds: FundOption[] }> {
  const [rows, funds] = await Promise.all([
    db
      .select({
        id: investments.id,
        name: investments.name,
        institution: investments.institution,
        balance: investments.balance,
        fundId: investments.fundId,
        fundConfirmedAt: investments.fundConfirmedAt,
        createdAt: investments.createdAt,
      })
      .from(investments)
      .orderBy(desc(investments.createdAt)),
    listFundOptions(),
  ]);
  const holdings = unconfirmedHoldings(rows).map(({ id, name, institution, balance, fundId, createdAt }) => ({
    id,
    name,
    institution,
    balance,
    fundId,
    firstSeen: todayInSaoPaulo(createdAt),
  }));
  return { holdings, funds: holdings.length > 0 ? funds : [] };
}

export type FundInMonth = {
  id: string;
  name: string;
  color: string;
  /** Where new holdings fall (Investimentos). */
  isDefault: boolean;
  targetAmount: number | null;
  targetMonth: YearMonth | null;
  balance: number;
  /** Net deposits in the month (buys − sells), positive cents. */
  deposited: number;
  /** What the fund asks of the month (`monthly.amount`): only a deadline fund asks. */
  monthly: FundMonthly;
  /** What it takes from the month: the larger of what it asks and what was deposited; only deposited once the month is over. */
  counted: number;
  /** When it reaches its target at the pace of its deposits (see `arrivalAtPace`). */
  arrival: YearMonth | null;
};

/** The motivos (funds) with what is in them, and the holdings' buys and sells from `since` on. */
async function fundsWithMovements(since: IsoDate) {
  const [funds, holdings, movements] = await Promise.all([
    db
      .select({
        id: reserves.id,
        name: reserves.name,
        color: reserves.color,
        isDefault: reserves.isDefault,
        targetAmount: reserves.targetAmount,
        targetMonth: reserves.targetMonth,
      })
      .from(reserves)
      // Deadlines first, then targets, the default last.
      .orderBy(asc(reserves.isDefault), sql`${reserves.targetMonth} nulls last`, sql`${reserves.targetAmount} is null`, asc(reserves.name)),
    db.select({ externalId: investments.externalId, fundId: investments.fundId, balance: investments.balance }).from(investments).where(isNotNull(investments.fundId)),
    db
      .select({ investmentExternalId: investmentMovements.investmentExternalId, date: investmentMovements.date, type: investmentMovements.type, amount: investmentMovements.amount })
      .from(investmentMovements)
      .where(gte(investmentMovements.date, since)),
  ]);
  return { funds, holdings, movements };
}

type FundData = Awaited<ReturnType<typeof fundsWithMovements>>;

/**
 * Each fund in `month`, and the month's net deposits into all of them. `fundData` holds the
 * movements from the start of `month`, or of the pace window, whichever is earlier. A month
 * ahead takes the months before it as deposited.
 */
function fundsInMonth(fundData: FundData, month: YearMonth, today: IsoDate): { funds: FundInMonth[]; saved: number } {
  const current = today.slice(0, 7);
  const ahead = month > current;
  const since = monthRange(ahead ? current : month).start;
  const { start, end } = monthRange(month);
  const fundOf = new Map(fundData.holdings.map((h) => [h.externalId, h.fundId]));
  const balances = fundBalances(fundData.holdings);
  const sinceStart = fundContributions(fundData.movements.filter((m) => m.date >= since && m.date <= today), fundOf);
  const inMonth = fundContributions(ahead ? [] : fundData.movements.filter((m) => m.date >= start && m.date < end), fundOf);
  const byMonth = new Map<YearMonth, Map<string, number>>();
  for (let m = shiftYearMonth(current, 1 - PACE_MONTHS); m <= current; m = shiftYearMonth(m, 1)) {
    const range = monthRange(m);
    byMonth.set(m, fundContributions(fundData.movements.filter((mv) => mv.date >= range.start && mv.date < range.end), fundOf));
  }
  const past = month < current;
  const funds = fundData.funds.map((f): FundInMonth => {
    const balance = balances.get(f.id) ?? 0;
    const input = { ...f, balance, contributed: sinceStart.get(f.id) ?? 0 };
    const deposited = Math.max(0, inMonth.get(f.id) ?? 0);
    const monthly = ahead ? projectedFundMonthly(input, current, month) : fundMonthly(input, month);
    const deposits = new Map([...byMonth].map(([m, totals]) => [m, totals.get(f.id) ?? 0]));
    return {
      ...f,
      balance,
      deposited,
      monthly,
      counted: fundCounted({ asked: monthly.amount, deposited, past }),
      arrival: arrivalAtPace({ targetAmount: f.targetAmount, balance }, deposits, current),
    };
  });
  return { funds, saved: [...inMonth.values()].reduce((sum, v) => sum + v, 0) };
}

/** Each fund in `month`, what was deposited in all of them and what the deadline funds ask. */
export const getFundsMonth = cache(async (month: YearMonth): Promise<{ funds: FundInMonth[]; saved: number; asked: number }> => {
  const current = currentYearMonth();
  const paceStart = shiftYearMonth(current, 1 - PACE_MONTHS);
  // From the month's start or the pace window's, whichever is earlier.
  const data = await fundsWithMovements(monthRange(month < paceStart ? month : paceStart).start);
  const { funds, saved } = fundsInMonth(data, month, todayInSaoPaulo());
  return { funds, saved, asked: funds.reduce((sum, f) => sum + f.monthly.amount, 0) };
});
