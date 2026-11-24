import { categorize, type CompiledRule } from "@/features/rules/engine";
import { assignExternalIds } from "./external-id";
import { normalizeDescription } from "./normalize";
import type { RawTransaction } from "./types";

export type PreparedTransaction = RawTransaction & {
  externalId: string;
  normalizedDescription: string;
  categoryId: string | null;
};

/** Source-agnostic pipeline: normalize → externalId → rules. Same for files and Pluggy. */
export function prepareTransactions(rows: RawTransaction[], rules: CompiledRule[]): PreparedTransaction[] {
  return assignExternalIds(rows).map((tx) => {
    const normalizedDescription = normalizeDescription(tx.description);
    return { ...tx, normalizedDescription, categoryId: categorize(normalizedDescription, rules) };
  });
}
