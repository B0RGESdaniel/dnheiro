import { formatIsoDate, type IsoDate } from "@/lib/dates";

export type NetWorthParts = { cash: number; investments: number; cardDebt: number };

export function netWorthOf({ cash, investments, cardDebt }: NetWorthParts): number {
  return cash + investments - cardDebt;
}

/** What is still owed on cards: unpaid bills plus the current, not yet closed one. */
export function cardDebtOf(cards: { openAmount: number; unpaid: { owed: number }[] }[]): number {
  return cards.reduce((sum, card) => sum + card.openAmount + card.unpaid.reduce((s, b) => s + b.owed, 0), 0);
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

const GROUPS: { label: string; matches: (i: InvestmentLike) => boolean }[] = [
  { label: "Renda fixa", matches: (i) => i.type === "FIXED_INCOME" },
  { label: "Fundos imobiliários", matches: (i) => i.type === "EQUITY" && i.subtype === "REAL_ESTATE_FUND" },
  { label: "Ações", matches: (i) => i.type === "EQUITY" || i.type === "ETF" },
  { label: "Fundos", matches: (i) => i.type === "MUTUAL_FUND" },
  { label: "Previdência", matches: (i) => i.type === "SECURITY" },
  { label: "Outros", matches: () => true },
];

export type InvestmentGroup<T extends InvestmentLike> = { label: string; total: number; items: T[] };

/** Active holdings by asset class, largest first; fully withdrawn ones are left out. */
export function groupInvestments<T extends InvestmentLike>(investments: T[]): InvestmentGroup<T>[] {
  const groups = GROUPS.map((g) => ({ label: g.label, total: 0, items: [] as T[] }));
  for (const inv of investments) {
    if (inv.status === "TOTAL_WITHDRAWAL" || inv.balance === 0) continue;
    const group = groups[GROUPS.findIndex((g) => g.matches(inv))]!;
    group.items.push(inv);
    group.total += inv.balance;
  }
  for (const g of groups) g.items.sort((a, b) => b.balance - a.balance);
  return groups.filter((g) => g.items.length > 0).sort((a, b) => b.total - a.total);
}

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

/** "115% do CDI · vence 03/11/2027"; empty when Pluggy gives neither. */
export function investmentTerms(inv: Pick<InvestmentLike, "rate" | "rateType" | "dueDate">): string {
  const parts: string[] = [];
  const rate = rateLabel(inv);
  if (rate) parts.push(rate);
  if (inv.dueDate) parts.push(`vence ${formatIsoDate(inv.dueDate)}`);
  return parts.join(" · ");
}
