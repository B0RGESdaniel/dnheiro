import { normalizeDescription } from "@/features/import/normalize";
import { suggestPattern } from "@/features/rules/suggest-pattern";
import type { IsoDate } from "@/lib/dates";
import type { Cadence } from "./schedule";
import type { RecurringInput } from "./schema";

export type OccurrenceLike = { date: IsoDate; amount: number; normalizedDescription: string; accountId: string };

export type DraftCharge = { matchType: "contains"; pattern: string; expectedAmount: number; tolerancePct: number };

export type RecurringDraft = {
  name: string;
  accountId: string | null;
  /** One per occurrence a month (or year) usually has, biggest first. */
  charges: DraftCharge[];
  cadence: Cadence;
  day: number;
  month: number | null;
  startDate: IsoDate;
};

/** Gaps this long between occurrences mean a yearly expense. */
const YEARLY_GAP_DAYS = 200;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

function commonPrefix(values: string[]): string {
  return values.reduce((prefix, v) => {
    let i = 0;
    while (i < prefix.length && prefix[i] === v[i]) i++;
    return prefix.slice(0, i);
  });
}

/** A "contains" pattern shared by every occurrence: the suggested one, else their common start. */
function sharedPattern(descriptions: string[]): string {
  const suggested = suggestPattern(descriptions[0]!);
  if (suggested && descriptions.every((d) => d.includes(normalizeDescription(suggested)))) return suggested;
  const prefix = commonPrefix(descriptions).replace(/[\s\d*-]+$/, "").trim();
  return prefix.length >= 3 ? prefix : descriptions[0]!;
}

/** A charge from the occurrences of the same rank in each period. */
function draftCharge(occurrences: OccurrenceLike[]): DraftCharge {
  const amounts = occurrences.map((o) => Math.abs(o.amount));
  const expectedAmount = median(amounts);
  const maxDeviation = Math.max(...amounts.map((a) => Math.abs(a - expectedAmount)));
  return {
    matchType: "contains",
    pattern: sharedPattern(occurrences.map((o) => o.normalizedDescription)),
    expectedAmount,
    tolerancePct: maxDeviation === 0 ? 0 : Math.min(100, Math.ceil((maxDeviation / expectedAmount) * 100)),
  };
}

/**
 * Prefills "Tornar recorrente" from occurrences the user picked; every field stays editable.
 * Periods with several occurrences (a price and its tax) give one charge per rank by amount.
 */
export function draftFromOccurrences(occurrences: OccurrenceLike[]): RecurringDraft {
  if (occurrences.length === 0) throw new Error("No occurrences");
  const sorted = [...occurrences].sort((a, b) => a.date.localeCompare(b.date));
  const firstDates = [...new Set(sorted.map((o) => o.date.slice(0, 7)))].map((m) => sorted.find((o) => o.date.startsWith(m))!.date);
  const gaps = firstDates.slice(1).map((d, i) => (Date.parse(d) - Date.parse(firstDates[i]!)) / 86_400_000);
  const cadence: Cadence = gaps.length > 0 && median(gaps) >= YEARLY_GAP_DAYS ? "yearly" : "monthly";

  const byPeriod = new Map<string, OccurrenceLike[]>();
  for (const o of sorted) {
    const period = cadence === "monthly" ? o.date.slice(0, 7) : o.date.slice(0, 4);
    byPeriod.set(period, [...(byPeriod.get(period) ?? []), o]);
  }
  const groups = [...byPeriod.values()].map((g) => [...g].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)));
  const chargeCount = Math.max(...groups.map((g) => g.length));
  const charges = Array.from({ length: chargeCount }, (_, rank) => draftCharge(groups.flatMap((g) => g[rank] ?? [])));

  const latest = sorted[sorted.length - 1]!;
  const accounts = new Set(sorted.map((o) => o.accountId));
  return {
    name: charges[0]!.pattern,
    accountId: accounts.size === 1 ? latest.accountId : null,
    charges,
    cadence,
    day: median(sorted.map((o) => Number(o.date.slice(8, 10)))),
    month: cadence === "yearly" ? Number(latest.date.slice(5, 7)) : null,
    startDate: sorted[0]!.date,
  };
}

/** The form's starting values from a draft: new charges, a 2-day window, the category to suggest. */
export function draftToInput(draft: RecurringDraft, categoryId: string | null): RecurringInput {
  return { ...draft, charges: draft.charges.map((c) => ({ ...c, id: null })), windowDays: 2, categoryId };
}
