import type { Bank, FileKind, RawTransaction } from "@/features/import/types";
import type { MappedInvestment, MappedInvestmentMovement } from "@/sources/pluggy/map";
import type { IsoDate } from "@/lib/dates";

/** Where a batch of transactions came from; stored as `transactions.source`. */
export type TransactionOrigin = "ofx" | "csv" | "pluggy";

export type SourceResult = {
  origin: TransactionOrigin;
  /** Statement (checking account) or bill (credit card). */
  kind: FileKind;
  bank: Bank;
  /** Not yet normalized, without ids or categories: prepareTransactions() handles that. */
  transactions: RawTransaction[];
  /** Current balance reported by the provider, in cents; cards negative (what is owed, future installments included). */
  balance?: number;
  /** When the provider last collected this account from the bank, if it tracks that. */
  providerUpdatedAt?: Date | null;
};

/**
 * Anything that yields raw transactions. OFX/CSV files and Pluggy (Open Finance)
 * are interchangeable: their output goes through the same pipeline
 * (prepareTransactions → upsert by (accountId, externalId)).
 */
export interface TransactionSource<Input> {
  readonly name: string;
  fetchTransactions(input: Input): Promise<SourceResult>;
}

/** An account as a provider sees it, to be matched to `accounts.externalId`. */
export type ProviderAccount = {
  externalId: string;
  name: string;
  type: "checking" | "credit";
  institution: string;
};

export type SyncInput = {
  /** Provider account id (`accounts.externalId` where source = 'pluggy'). */
  externalAccountId: string;
  from: IsoDate;
  to: IsoDate;
};

export type ProviderBill = { externalId: string; dueDate: IsoDate; closeDate: IsoDate; totalAmount: number };

/** A source that can be polled on a schedule, without a user uploading anything. */
export interface SyncableSource extends TransactionSource<SyncInput> {
  isConfigured(): boolean;
  listAccounts(): Promise<ProviderAccount[]>;
  /** Credit cards only. */
  fetchBills(externalAccountId: string): Promise<ProviderBill[]>;
  /** Every investment of every connected item, including fully withdrawn ones. */
  fetchInvestments(): Promise<ProviderInvestment[]>;
  /** Every movement of the given investments (by external id). */
  fetchInvestmentMovements(investmentExternalIds: string[]): Promise<ProviderInvestmentMovement[]>;
}

export type ProviderInvestment = MappedInvestment;
export type ProviderInvestmentMovement = MappedInvestmentMovement;
