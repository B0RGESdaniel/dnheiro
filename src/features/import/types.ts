import type { IsoDate } from "@/lib/dates";

export type Installment = { number: number; total: number };

/** A transaction as read from a file or provider, before normalization and ids. */
export type RawTransaction = {
  /** Stable id from the source (OFX FITID, Nubank "Identificador"). Null → hashed. */
  externalId: string | null;
  /** Day the transaction counts in. For installments: purchase date + (n - 1) months. */
  date: IsoDate;
  /** Cents. Negative = outflow. */
  amount: number;
  /** Original description, as shown by the bank. */
  description: string;
  installment: Installment | null;
  /** Provider's bill id for card purchases (Pluggy), to link them to `bills`. */
  externalBillId?: string | null;
  /** Not yet posted by the bank (Pluggy); may change or disappear on the next sync. */
  isPending?: boolean;
};

export type FileKind = "statement" | "bill";
export type Bank = "c6" | "nubank" | "generic";
export type FileFormat = "csv" | "ofx";

export type ParsedFile = {
  format: FileFormat;
  bank: Bank;
  kind: FileKind;
  transactions: RawTransaction[];
};
