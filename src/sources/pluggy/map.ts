import type { RawTransaction } from "@/features/import/types";
import { addMonths, todayInSaoPaulo, type IsoDate } from "@/lib/dates";

/** The subset of Pluggy's Transaction we rely on (keeps the mapping testable). */
export type PluggyTransactionLike = {
  id: string;
  date: Date | string;
  description: string;
  amount: number;
  status?: string;
  creditCardMetadata: {
    installmentNumber?: number;
    totalInstallments?: number;
    purchaseDate?: Date | string;
    billId?: string;
  } | null;
};

export type PluggyBillLike = {
  id: string;
  dueDate: Date | string;
  billClosingDate: Date | string | null;
  totalAmount: number;
};

export type PluggyAccountKind = "checking" | "credit";

export const PLUGGY_ID_PREFIX = "pluggy:";

/** Reais (float, sometimes with 4 decimals) → integer cents. */
export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/**
 * Pluggy dates are instants in UTC. A real timestamp is converted to the São Paulo
 * calendar day (01:57Z is 22:57 of the previous day there); a bare date (midnight UTC,
 * used for due/purchase dates) is taken as is.
 */
export function pluggyDate(value: Date | string): IsoDate {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid Pluggy date: ${String(value)}`);
  const iso = date.toISOString();
  return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : todayInSaoPaulo(date);
}

/** "Transferência enviada pelo Pix|FULANO" → "Transferência enviada pelo Pix - FULANO". */
export function cleanDescription(description: string): string {
  return description
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" - ")
    .replace(/\s+/g, " ");
}

/**
 * Card amounts come with purchases positive and get flipped. Pending transactions are
 * kept but flagged: once posted they may change description, amount and even id.
 */
export function mapTransaction(tx: PluggyTransactionLike, kind: PluggyAccountKind): RawTransaction {
  const meta = tx.creditCardMetadata;
  const installment =
    meta?.installmentNumber && meta.totalInstallments && meta.totalInstallments > 1
      ? { number: meta.installmentNumber, total: meta.totalInstallments }
      : null;
  // Same rule as file imports: each installment counts in the month it falls.
  const date =
    installment && meta?.purchaseDate
      ? addMonths(pluggyDate(meta.purchaseDate), installment.number - 1)
      : pluggyDate(tx.date);

  const cents = toCents(tx.amount);
  return {
    externalId: `${PLUGGY_ID_PREFIX}${tx.id}`,
    date,
    amount: kind === "credit" ? -cents : cents,
    description: cleanDescription(tx.description),
    installment,
    externalBillId: meta?.billId ? `${PLUGGY_ID_PREFIX}${meta.billId}` : null,
    isPending: tx.status === "PENDING",
  };
}

export type MappedBill = { externalId: string; dueDate: IsoDate; closeDate: IsoDate; totalAmount: number };

/** Bills without a closing date assume it a week before the due date. */
export function mapBill(bill: PluggyBillLike): MappedBill {
  const dueDate = pluggyDate(bill.dueDate);
  let closeDate: IsoDate;
  if (bill.billClosingDate) {
    closeDate = pluggyDate(bill.billClosingDate);
  } else {
    const d = new Date(`${dueDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 7);
    closeDate = d.toISOString().slice(0, 10);
  }
  return { externalId: `${PLUGGY_ID_PREFIX}${bill.id}`, dueDate, closeDate, totalAmount: toCents(bill.totalAmount) };
}

/** The subset of Pluggy's Investment we rely on. */
export type PluggyInvestmentLike = {
  id: string;
  name: string;
  type: string;
  subtype: string | null;
  status: string | null;
  issuer: string | null;
  institution?: { name: string | null } | null;
  balance: number;
  amount: number | null;
  amountOriginal: number | null;
  amountWithdrawal?: number | null;
  dueDate: Date | string | null;
  gracePeriodDate?: Date | string | null;
  rate: number | null;
  rateType: string | null;
};

export type MappedInvestment = {
  externalId: string;
  name: string;
  type: string;
  subtype: string | null;
  status: string | null;
  issuer: string | null;
  institution: string | null;
  balance: number;
  withdrawable: number | null;
  grossAmount: number | null;
  investedAmount: number | null;
  dueDate: IsoDate | null;
  gracePeriodDate: IsoDate | null;
  rate: number | null;
  rateType: string | null;
};

const cents = (amount: number | null) => (amount === null ? null : toCents(amount));

export function mapInvestment(inv: PluggyInvestmentLike): MappedInvestment {
  return {
    externalId: `${PLUGGY_ID_PREFIX}${inv.id}`,
    name: inv.name.trim().replace(/\s+/g, " "),
    type: inv.type,
    subtype: inv.subtype,
    status: inv.status,
    issuer: inv.issuer?.trim() || null,
    institution: inv.institution?.name?.trim() || null,
    balance: toCents(inv.balance),
    withdrawable: cents(inv.amountWithdrawal ?? null),
    grossAmount: cents(inv.amount),
    investedAmount: cents(inv.amountOriginal),
    dueDate: inv.dueDate ? pluggyDate(inv.dueDate) : null,
    gracePeriodDate: inv.gracePeriodDate ? pluggyDate(inv.gracePeriodDate) : null,
    rate: inv.rate,
    rateType: inv.rateType,
  };
}

/** The subset of Pluggy's InvestmentTransaction we rely on. */
export type PluggyInvestmentTransactionLike = {
  id: string;
  type: string | null;
  movementType: string;
  amount: number | null;
  netAmount: number | null;
  date: Date | string;
  description: string | null;
};

export type MappedInvestmentMovement = {
  externalId: string;
  investmentExternalId: string;
  date: IsoDate;
  type: string | null;
  movementType: string;
  amount: number;
  description: string | null;
};

/** A holding's movement; null when Pluggy gives no amount. Net amount (after fees) when there is one. */
export function mapInvestmentMovement(
  tx: PluggyInvestmentTransactionLike,
  investmentExternalId: string,
): MappedInvestmentMovement | null {
  const amount = tx.netAmount ?? tx.amount;
  if (amount === null) return null;
  return {
    externalId: `${PLUGGY_ID_PREFIX}${tx.id}`,
    investmentExternalId,
    date: pluggyDate(tx.date),
    type: tx.type,
    movementType: tx.movementType,
    amount: Math.abs(toCents(amount)),
    description: tx.description?.trim() || null,
  };
}
