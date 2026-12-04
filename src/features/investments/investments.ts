import { RANGES, rangeStart, type InvestmentLike, type Range } from "@/features/net-worth/net-worth";
import { addDays, formatIsoDate, type IsoDate, type YearMonth } from "@/lib/dates";

export type Movement = {
  investmentExternalId: string;
  date: IsoDate;
  type: string | null;
  movementType: string;
  /** Positive cents. */
  amount: number;
};

export type MovementKind = "buy" | "sell" | "income" | "tax";

/** Types whose money is paid out to the account (FII dividends, interest) without touching the balance. */
const INCOME_TYPES = new Set(["INTEREST", "DIVIDEND", "DIVIDENDS", "JCP", "INCOME", "YIELD"]);

/** Income paid out, taxes, or money put in (CREDIT) / taken out (DEBIT) of the holding. */
export function movementKind(m: Pick<Movement, "type" | "movementType">): MovementKind {
  if (m.type && INCOME_TYPES.has(m.type)) return "income";
  if (m.type === "TAX") return "tax";
  return m.movementType === "CREDIT" ? "buy" : "sell";
}

/** Total balance of all holdings on a day (cents). */
export type DayTotal = { date: IsoDate; balance: number };

export type MonthRow = {
  month: YearMonth;
  buys: number;
  sells: number;
  income: number;
  /**
   * Change of the balance less the money put in, plus the money taken out: what the holdings
   * earned (or lost) by themselves. Null without a balance to measure from.
   */
  growth: number | null;
  /** When the month has no balance before it: the day growth is measured from. */
  growthSince: IsoDate | null;
  /** Last balance of the month; null when none was recorded. */
  endBalance: number | null;
};

const monthOf = (date: IsoDate) => date.slice(0, 7);

/**
 * Month by month, newest first, from `months`: the movements, and growth measured between the
 * last balance before the month (or the month's first one) and the month's last balance.
 */
export function monthlyHistory(input: { months: readonly YearMonth[]; movements: readonly Movement[]; days: readonly DayTotal[] }): MonthRow[] {
  const days = [...input.days].sort((a, b) => a.date.localeCompare(b.date));
  return input.months.map((month): MonthRow => {
    const moves = input.movements.filter((m) => monthOf(m.date) === month);
    const total = (kind: MovementKind, list = moves) => list.filter((m) => movementKind(m) === kind).reduce((s, m) => s + m.amount, 0);

    const inMonth = days.filter((d) => monthOf(d.date) === month);
    const end = inMonth.at(-1) ?? null;
    const before = days.filter((d) => monthOf(d.date) < month).at(-1);
    const start = before ?? inMonth[0];
    let growth: number | null = null;
    if (end && start && start.date < end.date) {
      const between = input.movements.filter((m) => m.date > start.date && m.date <= end.date);
      growth = end.balance - start.balance - total("buy", between) + total("sell", between);
    }
    return {
      month,
      buys: total("buy"),
      sells: total("sell"),
      income: total("income"),
      growth,
      growthSince: growth !== null && !before ? start!.date : null,
      endBalance: end?.balance ?? null,
    };
  });
}

/** How the allocation legend reads each slice: its share of the total or its amount. */
export type AllocationView = "share" | "value";

export const ALLOCATION_VIEW_LABELS: Record<AllocationView, string> = { share: "%", value: "R$" };

export type HoldingLike = InvestmentLike & { issuer: string | null };

const CLASS_LABELS: Record<string, string> = {
  CDB: "CDB",
  LCA: "LCA",
  LCI: "LCI",
  TREASURY: "Tesouro",
  REAL_ESTATE_FUND: "FII",
  STOCK: "Ações",
  ETF: "ETF",
  BDR: "BDR",
};

const TYPE_LABELS: Record<string, string> = {
  FIXED_INCOME: "Renda fixa",
  EQUITY: "Renda variável",
  MUTUAL_FUND: "Fundos",
  SECURITY: "Previdência",
  ETF: "ETF",
};

/** "NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO, …" → "NU FINANCEIRA S.A.". */
const shortIssuer = (issuer: string) => issuer.split(" - ")[0]!.trim();

/** "CDB", "FII", "Ações"…: the holding's product, else its broad type. */
export function assetClassLabel(h: Pick<HoldingLike, "type" | "subtype">): string {
  return (h.subtype && CLASS_LABELS[h.subtype]) || TYPE_LABELS[h.type] || "Outros";
}

export type Slice = { label: string; total: number; share: number; count: number };

/** How the items with money split by their label, biggest first; `share` in 0–1. */
export function allocation(items: readonly { label: string; balance: number }[]): Slice[] {
  const active = items.filter((i) => i.balance > 0);
  const total = active.reduce((s, i) => s + i.balance, 0);
  const slices = new Map<string, { total: number; count: number }>();
  for (const i of active) {
    const slice = slices.get(i.label) ?? { total: 0, count: 0 };
    slice.total += i.balance;
    slice.count += 1;
    slices.set(i.label, slice);
  }
  return [...slices]
    .map(([label, s]) => ({ label, ...s, share: total > 0 ? s.total / total : 0 }))
    .sort((a, b) => b.total - a.total);
}

/** Balance less what was put in, when Pluggy reports what was put in; null otherwise. */
export function yieldOf(h: Pick<InvestmentLike, "balance" | "investedAmount">): number | null {
  return h.investedAmount ? h.balance - h.investedAmount : null;
}

/** Income paid out by each holding since `since` (inclusive), by external id. */
export function incomeSince(movements: readonly Movement[], since: IsoDate): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of movements) {
    if (m.date < since || movementKind(m) !== "income") continue;
    out.set(m.investmentExternalId, (out.get(m.investmentExternalId) ?? 0) + m.amount);
  }
  return out;
}

/** Where the holding is: the institution Pluggy reports, else the issuer (fixed income), short names. */
export function institutionLabel(h: { institution: string | null; issuer: string | null }): string | null {
  const name = h.institution ?? h.issuer;
  return name ? shortIssuer(name) : null;
}

export type LiquidityInput = Pick<HoldingLike, "type" | "dueDate"> & {
  withdrawable: number | null;
  gracePeriodDate: IsoDate | null;
  liquidityOverride: string | null;
};

/**
 * When the money can be taken out. Pluggy has no such field, so it's derived: stocks, FIIs and
 * ETFs settle in D+2; fixed income is daily when something can be withdrawn now, else locked by
 * a grace period or until maturity. What the user typed wins; null when nothing tells.
 */
export function liquidityOf(h: LiquidityInput, today: IsoDate): string | null {
  if (h.liquidityOverride) return h.liquidityOverride;
  if (h.type === "EQUITY" || h.type === "ETF") return "D+2";
  if (h.type !== "FIXED_INCOME") return null;
  if (h.gracePeriodDate && h.gracePeriodDate > today) return `Carência até ${formatIsoDate(h.gracePeriodDate)}`;
  if (h.withdrawable !== null && h.withdrawable > 0) return "Diária";
  if (h.withdrawable === 0 && h.dueDate) return "No vencimento";
  return null;
}

export type PerformancePoint = {
  date: IsoDate;
  /** Balance recorded that day. */
  total: number;
  /** Earned since the first point, in cents: the change in balance less the money put in. */
  earned: number;
  /** Money put in since the first point, net of withdrawals. */
  contributed: number;
  /** Time-weighted return since the first point (0.012 = 1.2%): each stretch between balances compounded, flows excluded. */
  twr: number;
};

/**
 * Day by day from the first recorded balance on or after `from` (null = all of them): what was earned
 * and the time-weighted return, with buys and sells between two balances taken out as money put in or
 * taken out. Income paid out and taxes stay in the return. Only recorded balances; nothing is rebuilt.
 */
export function performanceSeries(input: { days: readonly DayTotal[]; movements: readonly Movement[]; from: IsoDate | null }): PerformancePoint[] {
  const { from } = input;
  const days = input.days.filter((d) => from === null || d.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  const points: PerformancePoint[] = [];
  for (const [i, day] of days.entries()) {
    const prev = days[i - 1];
    const last = points.at(-1);
    if (!prev || !last) {
      points.push({ date: day.date, total: day.balance, earned: 0, contributed: 0, twr: 0 });
      continue;
    }
    const flow = input.movements
      .filter((m) => m.date > prev.date && m.date <= day.date)
      .reduce((s, m) => {
        const kind = movementKind(m);
        return kind === "buy" ? s + m.amount : kind === "sell" ? s - m.amount : s;
      }, 0);
    const twr = prev.balance > 0 ? (1 + last.twr) * ((day.balance - flow) / prev.balance) - 1 : last.twr;
    points.push({
      date: day.date,
      total: day.balance,
      earned: last.earned + day.balance - prev.balance - flow,
      contributed: last.contributed + flow,
      twr,
    });
  }
  return points;
}

/**
 * The ranges worth offering with history starting on `first`: one that starts before it would show
 * the same as "Tudo", so it is left out. The shortest range and "Tudo" always stay.
 */
export function availableRanges(first: IsoDate, today: IsoDate): Range[] {
  return RANGES.filter((range, i) => {
    const start = rangeStart(range, today);
    return i === 0 || start === null || start > first;
  });
}

export type BucketUnit = "day" | "week" | "month";

/** How the earnings bars group the days: by day in 1M, by week in 3M, by month in the longer ranges. */
export function bucketUnitOf(range: Range): BucketUnit {
  return range === "1m" ? "day" : range === "3m" ? "week" : "month";
}

export type EarningsBucket = {
  /** The day, the week's Monday, or the month's first day. */
  start: IsoDate;
  /** Earned in the bucket, in cents (buys and sells left out). */
  earned: number;
  /** The bucket's time-weighted return (0.01 = 1%). */
  ret: number;
  /** Still running: it holds today. */
  ongoing: boolean;
};

function bucketStart(date: IsoDate, unit: BucketUnit): IsoDate {
  if (unit === "day") return date;
  if (unit === "month") return `${date.slice(0, 7)}-01`;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

/** What each day, week or month earned, from the change between consecutive points of `performanceSeries`. */
export function earningsBuckets(points: readonly PerformancePoint[], unit: BucketUnit, today: IsoDate): EarningsBucket[] {
  const buckets: EarningsBucket[] = [];
  const current = bucketStart(today, unit);
  for (const [i, point] of points.entries()) {
    const prev = points[i - 1];
    if (!prev) continue;
    const start = bucketStart(point.date, unit);
    let bucket = buckets.at(-1);
    if (bucket?.start !== start) {
      bucket = { start, earned: 0, ret: 0, ongoing: start === current };
      buckets.push(bucket);
    }
    bucket.earned += point.earned - prev.earned;
    bucket.ret = (1 + bucket.ret) * ((1 + point.twr) / (1 + prev.twr)) - 1;
  }
  return buckets;
}
