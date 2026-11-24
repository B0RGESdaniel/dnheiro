import type { IsoDate } from "@/lib/dates";

export type StoredPending = { id: string; externalId: string; date: IsoDate };

/**
 * Pending rows we stored earlier that the provider no longer returns inside the window
 * were posted under a new id or cancelled: they must go, or the purchase counts twice.
 * Rows before the window weren't asked for, so nothing can be concluded about them.
 */
export function stalePendingIds(stored: StoredPending[], fetchedExternalIds: Set<string>, windowFrom: IsoDate): string[] {
  return stored.filter((row) => row.date >= windowFrom && !fetchedExternalIds.has(row.externalId)).map((row) => row.id);
}

/** Starts early enough to re-check every pending row still stored. */
export function syncWindowStart(input: {
  firstSyncFrom: IsoDate;
  lastSynced: IsoDate | null;
  overlapDays: number;
  oldestPending: IsoDate | null;
}): IsoDate {
  if (!input.lastSynced) return input.firstSyncFrom;
  const d = new Date(`${input.lastSynced}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - input.overlapDays);
  const overlapFrom = d.toISOString().slice(0, 10);
  return input.oldestPending && input.oldestPending < overlapFrom ? input.oldestPending : overlapFrom;
}
