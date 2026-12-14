import { addMonths, type IsoDate } from "@/lib/dates";

export type NetWorthParts = { cash: number; investments: number; cardDebt: number };

export function netWorthOf({ cash, investments, cardDebt }: NetWorthParts): number {
  return cash + investments - cardDebt;
}

/**
 * What is owed on cards: the balance the bank reports (negative, future installments included);
 * without one, the unpaid bills plus the current, not yet closed one.
 */
export function cardDebtOf(cards: { balance: number | null; openAmount: number; unpaid: { owed: number }[] }[]): number {
  return cards.reduce(
    (sum, card) => sum + (card.balance !== null ? -card.balance : card.openAmount + card.unpaid.reduce((s, b) => s + b.owed, 0)),
    0,
  );
}

/** A balance on a day (cents; cards negative). */
export type BalancePoint = { date: IsoDate; balance: number };

export type NetWorthPoint = { date: IsoDate; assets: number; debts: number; netWorth: number };

export const RANGES = ["1m", "3m", "ytd", "1y", "all"] as const;
export type Range = (typeof RANGES)[number];
export const RANGE_LABELS: Record<Range, string> = { "1m": "1M", "3m": "3M", ytd: "YTD", "1y": "1A", all: "Tudo" };
/** The range in a sentence: "+R$ 120,00 nos últimos 3 meses". */
export const RANGE_PHRASES: Record<Range, string> = {
  "1m": "no último mês",
  "3m": "nos últimos 3 meses",
  ytd: "no ano",
  "1y": "no último ano",
  all: "desde o início",
};

/** The net worth chart: one line, or assets and debts as two. */
export type NetWorthView = "net" | "split";

/** First day shown for a range; null = all the history. */
export function rangeStart(range: Range, today: IsoDate): IsoDate | null {
  if (range === "1m") return addMonths(today, -1);
  if (range === "3m") return addMonths(today, -3);
  if (range === "1y") return addMonths(today, -12);
  if (range === "ytd") return `${today.slice(0, 4)}-01-01`;
  return null;
}

/** The series' value on a day: its last point up to it (balances only change on sync). */
function valueOn(points: readonly BalancePoint[], date: IsoDate): number | undefined {
  let value: number | undefined;
  for (const p of points) {
    if (p.date > date) break;
    value = p.balance;
  }
  return value;
}

/** The first recorded day across the series; null without data. */
export function historyStart(input: readonly (readonly BalancePoint[])[]): IsoDate | null {
  const dates = input.flatMap((s) => s.map((p) => p.date)).sort();
  return dates[0] ?? null;
}

/** The ranges the history reaches back to; "all" always. */
export function availableRanges(start: IsoDate | null, today: IsoDate): Range[] {
  return RANGES.filter((range) => {
    const from = rangeStart(range, today);
    return from === null || (start !== null && start <= from);
  });
}

/**
 * Net worth per recorded day from `from` on, summing the given series (accounts, the investments'
 * total). It starts at the first recorded day of any series; before its own first balance a series
 * counts with that first balance, so an account added later neither shortens the history nor shows
 * up as a jump. Positive values are assets, negative ones debts.
 */
export function netWorthSeries(input: readonly (readonly BalancePoint[])[], from: IsoDate | null): NetWorthPoint[] {
  const series = input.map((s) => [...s].sort((a, b) => a.date.localeCompare(b.date))).filter((s) => s.length > 0);
  const first = historyStart(series);
  if (first === null) return [];
  const start = from && from > first ? from : first;
  const dates = new Set(series.flatMap((s) => s.map((p) => p.date)).filter((d) => d >= start));
  dates.add(start);
  return [...dates].sort().map((date) => {
    let assets = 0;
    let debts = 0;
    for (const s of series) {
      const value = valueOn(s, date) ?? s[0]!.balance;
      if (value >= 0) assets += value;
      else debts -= value;
    }
    return { date, assets, debts, netWorth: assets - debts };
  });
}

/** How much the latest balance moved since `since` (from the first point when it starts later); null with less than two points. */
export function changeSince(input: readonly BalancePoint[], since: IsoDate): number | null {
  const points = [...input].sort((a, b) => a.date.localeCompare(b.date));
  const last = points.at(-1);
  const base = valueOn(points, since) ?? points.find((p) => p.date > since)?.balance;
  if (!last || base === undefined || points.length < 2) return null;
  return last.balance - base;
}

export type InvestmentLike = {
  id: string;
  name: string;
  type: string;
  subtype: string | null;
  status: string | null;
  balance: number;
  investedAmount: number | null;
  dueDate: IsoDate | null;
  rate: number | null;
  rateType: string | null;
};

/** "CDB - NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO, …" → "CDB - NU FINANCEIRA S.A.". */
export function shortInvestmentName(name: string): string {
  return name.split(" - ").slice(0, 2).join(" - ");
}

/** "115% do CDI", "IPCA + 6,5% a.a."; null without a rate. */
export function rateLabel(inv: Pick<InvestmentLike, "rate" | "rateType">): string | null {
  if (inv.rate === null) return null;
  const rate = `${inv.rate.toLocaleString("pt-BR")}%`;
  // Post-fixed on an interest rate is a percentage of it; on inflation, a spread over it.
  if (inv.rateType === "CDI" || inv.rateType === "SELIC") return `${rate} do ${inv.rateType}`;
  if (inv.rateType) return `${inv.rateType} + ${rate} a.a.`;
  return `${rate} a.a.`;
}

