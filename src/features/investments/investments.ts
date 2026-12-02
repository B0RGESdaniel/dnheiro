import type { InvestmentLike } from "@/features/net-worth/net-worth";
import { formatIsoDate, type IsoDate, type YearMonth } from "@/lib/dates";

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

export type Dimension = "liquidity" | "type";

export const DIMENSION_LABELS: Record<Dimension, string> = { liquidity: "Liquidez", type: "Tipo" };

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

/** The allocation group of a liquidity: "Carência até 03/11/2028" → "Carência"; unknown → "Sem informação". */
export function liquidityBucket(label: string | null): string {
  if (!label) return "Sem informação";
  return label.startsWith("Carência") ? "Carência" : label;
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

export type GrowthBar = {
  month: YearMonth;
  /** Balance at the end of the month (the last recorded one, or rebuilt from the movements). */
  total: number;
  /** What growth leaves: the money put in, net of withdrawals, plus whatever earned before the first balance. */
  contributed: number;
  /** Earned since the first recorded balance, cumulative; 0 before it. */
  growth: number;
  /** No balance recorded by then: the total is the first balance less the movements after the month. */
  rebuilt: boolean;
};

/**
 * Month by month, oldest first: how the balance splits into money put in and what it earned. The
 * earnings are only measured from the first recorded balance; earlier months are rebuilt from it by
 * undoing the buys and sells, so what they earned stays inside "contributed". Empty without a balance.
 */
export function growthSeries(input: { months: readonly YearMonth[]; movements: readonly Movement[]; days: readonly DayTotal[] }): GrowthBar[] {
  const days = [...input.days].sort((a, b) => a.date.localeCompare(b.date));
  const first = days[0];
  if (!first) return [];
  const net = (from: (m: Movement) => boolean) =>
    input.movements.filter(from).reduce((s, m) => {
      const kind = movementKind(m);
      return kind === "buy" ? s + m.amount : kind === "sell" ? s - m.amount : s;
    }, 0);

  return [...input.months]
    .sort()
    .filter((month) => month >= monthOf(first.date) || input.movements.some((m) => monthOf(m.date) <= month))
    .map((month): GrowthBar => {
      const last = days.filter((d) => monthOf(d.date) <= month).at(-1);
      if (!last) {
        const total = Math.max(0, first.balance - net((m) => monthOf(m.date) > month && m.date <= first.date));
        return { month, total, contributed: total, growth: 0, rebuilt: true };
      }
      const growth = last.balance - first.balance - net((m) => m.date > first.date && m.date <= last.date);
      return { month, total: last.balance, contributed: last.balance - growth, growth, rebuilt: false };
    });
}
