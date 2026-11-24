import { parseStatementFile } from "@/features/import/parsers";
import type { SourceResult, TransactionSource } from "./types";

export type FileInput = { bytes: Uint8Array };

/** OFX and the known CSV layouts (C6, Nubank), detected from the file contents. */
export const fileSource: TransactionSource<FileInput> = {
  name: "Arquivo (OFX/CSV)",
  async fetchTransactions({ bytes }): Promise<SourceResult> {
    const parsed = parseStatementFile(bytes);
    return { origin: parsed.format, kind: parsed.kind, bank: parsed.bank, transactions: parsed.transactions };
  },
};
