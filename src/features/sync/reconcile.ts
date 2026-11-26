import { addDays, type IsoDate } from "@/lib/dates";

export type StoredPending = { id: string; externalId: string; date: IsoDate; amount: number; normalizedDescription: string };

export type FetchedRow = { externalId: string; date: IsoDate; amount: number; normalizedDescription: string };

/** How far the posted date may drift from the pending one. */
const CARRY_OVER_DAYS = 3;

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

function firstWord(normalizedDescription: string): string {
  return normalizedDescription.split(/[^A-Z0-9]+/).find((w) => w.length >= 2) ?? "";
}

function similarDescriptions(a: string, b: string): boolean {
  if (a.includes(b) || b.includes(a)) return true;
  const word = firstWord(a);
  return word !== "" && word === firstWord(b);
}

/**
 * Pairs each stale pending row with the row the bank posted in its place (new id): same amount,
 * date within a few days, similar description. Only one-to-one pairs count; anything ambiguous
 * stays stale (deleted) and the fetched row arrives as new.
 */
export function pairPostedWithPending(stale: StoredPending[], fresh: FetchedRow[]): { pendingId: string; externalId: string }[] {
  const matches = (p: StoredPending, f: FetchedRow) =>
    p.amount === f.amount &&
    f.date >= addDays(p.date, -CARRY_OVER_DAYS) &&
    f.date <= addDays(p.date, CARRY_OVER_DAYS) &&
    similarDescriptions(p.normalizedDescription, f.normalizedDescription);
  const pairs: { pendingId: string; externalId: string }[] = [];
  for (const p of stale) {
    const candidates = fresh.filter((f) => matches(p, f));
    if (candidates.length !== 1) continue;
    const [only] = candidates as [FetchedRow];
    if (stale.filter((other) => matches(other, only)).length !== 1) continue;
    pairs.push({ pendingId: p.id, externalId: only.externalId });
  }
  return pairs;
}
