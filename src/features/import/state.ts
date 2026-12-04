import type { TransactionKind } from "@/features/transactions/kind";
import type { IsoDate } from "@/lib/dates";
import type { Bank, FileKind } from "./types";

export type PreviewRow = {
  key: string;
  date: IsoDate;
  description: string;
  amount: number;
  installment: string | null;
  categoryName: string | null;
  kind: TransactionKind;
  exists: boolean;
};

export type ImportPreview = {
  fileName: string;
  bank: Bank;
  kind: FileKind;
  accountName: string;
  newCount: number;
  existingCount: number;
  /** Rows dropped because Open Finance already covers that period. */
  skippedByCutover: number;
  rows: PreviewRow[];
  bill: { closeDate: IsoDate | ""; dueDate: IsoDate | ""; totalAmount: number } | null;
};

export type ImportState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "preview"; preview: ImportPreview }
  | { status: "done"; inserted: number; skipped: number; linkedToBill: boolean };

export const BANK_LABELS: Record<Bank, string> = { c6: "C6 Bank", nubank: "Nubank", generic: "OFX" };
export const KIND_LABELS: Record<FileKind, string> = { statement: "Extrato", bill: "Fatura" };
