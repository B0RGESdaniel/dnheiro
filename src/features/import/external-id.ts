import { createHash } from "node:crypto";
import type { RawTransaction } from "./types";

export type WithExternalId<T extends RawTransaction> = T & { externalId: string };

function fingerprint(tx: RawTransaction): string {
  const installment = tx.installment ? `${tx.installment.number}/${tx.installment.total}` : "";
  // Original description (not normalized): "PARC 3/10" and "PARC 4/10" must differ.
  return [tx.date, tx.amount, tx.description.trim(), installment].join("|");
}

/**
 * Fills missing externalIds with a deterministic hash. Identical rows in the same
 * file (two R$ 8,00 coffees on the same day) get an ordinal so neither is dropped;
 * re-importing the same period yields the same ids. Source ids that repeat within
 * a file are disambiguated the same way.
 */
export function assignExternalIds<T extends RawTransaction>(rows: T[]): WithExternalId<T>[] {
  const seen = new Map<string, number>();

  return rows.map((tx) => {
    const base = tx.externalId ?? `h:${fingerprint(tx)}`;
    const ordinal = seen.get(base) ?? 0;
    seen.set(base, ordinal + 1);

    if (tx.externalId !== null) {
      return { ...tx, externalId: ordinal === 0 ? tx.externalId : `${tx.externalId}#${ordinal}` };
    }
    const hash = createHash("sha256").update(`${base}|${ordinal}`).digest("hex").slice(0, 32);
    return { ...tx, externalId: `h:${hash}` };
  });
}
