import type { InvestmentLike } from "@/features/net-worth/net-worth";
import type { IsoDate, YearMonth } from "@/lib/dates";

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

export type Dimension = "class" | "issuer" | "index";

export const DIMENSION_LABELS: Record<Dimension, string> = { class: "Classe", issuer: "Emissor", index: "Indexador" };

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

function labelOf(h: HoldingLike, by: Dimension): string {
  if (by === "class") return (h.subtype && CLASS_LABELS[h.subtype]) || TYPE_LABELS[h.type] || "Outros";
  if (by === "issuer") return h.issuer ? shortIssuer(h.issuer) : h.type === "EQUITY" ? "Bolsa (B3)" : "Sem emissor";
  if (!h.rateType) return h.type === "FIXED_INCOME" ? "Prefixado" : "Renda variável";
  return h.rateType;
}

export type Slice = { label: string; total: number; share: number; count: number };

/** How the active holdings split by a dimension, biggest first; `share` in 0–1. */
export function diversification(holdings: readonly HoldingLike[], by: Dimension): Slice[] {
  const active = holdings.filter((h) => h.balance > 0 && h.status !== "TOTAL_WITHDRAWAL");
  const total = active.reduce((s, h) => s + h.balance, 0);
  const slices = new Map<string, { total: number; count: number }>();
  for (const h of active) {
    const label = labelOf(h, by);
    const slice = slices.get(label) ?? { total: 0, count: 0 };
    slice.total += h.balance;
    slice.count += 1;
    slices.set(label, slice);
  }
  return [...slices]
    .map(([label, s]) => ({ label, ...s, share: total > 0 ? s.total / total : 0 }))
    .sort((a, b) => b.total - a.total);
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

/** Short name for an investment: "CDB 115% do CDI" instead of the issuer's full legal name. */
export function investmentLabel(i: { name: string; rate: number | null; rateType: string | null }): string {
  const name = (i.name.split(" - ")[0] ?? i.name).trim();
  if (i.rate === null || !i.rateType) return name;
  const rate = i.rate.toLocaleString("pt-BR");
  return i.rateType === "CDI" ? `${name} ${rate}% do CDI` : `${name} ${rate}% ${i.rateType}`;
}
