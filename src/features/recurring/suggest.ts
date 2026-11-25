import { normalizeDescription } from "@/features/import/normalize";
import { suggestPattern } from "@/features/rules/suggest-pattern";
import type { IsoDate } from "@/lib/dates";
import type { Cadence, Direction } from "./schedule";

export type OccurrenceLike = { date: IsoDate; amount: number; normalizedDescription: string; accountId: string };

export type RecurringDraft = {
  name: string;
  matchType: "contains";
  pattern: string;
  accountId: string | null;
  direction: Direction;
  expectedAmount: number;
  tolerancePct: number;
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

/** Prefills "Tornar fixa" from occurrences the user picked; every field stays editable. */
export function draftFromOccurrences(occurrences: OccurrenceLike[]): RecurringDraft {
  if (occurrences.length === 0) throw new Error("No occurrences");
  const sorted = [...occurrences].sort((a, b) => a.date.localeCompare(b.date));
  const amounts = sorted.map((o) => Math.abs(o.amount));
  const expectedAmount = median(amounts);
  const maxDeviation = Math.max(...amounts.map((a) => Math.abs(a - expectedAmount)));

  const gaps = sorted.slice(1).map((o, i) => (Date.parse(o.date) - Date.parse(sorted[i]!.date)) / 86_400_000);
  const cadence: Cadence = gaps.length > 0 && median(gaps) >= YEARLY_GAP_DAYS ? "yearly" : "monthly";
  const latest = sorted[sorted.length - 1]!;
  const accounts = new Set(sorted.map((o) => o.accountId));
  const pattern = sharedPattern(sorted.map((o) => o.normalizedDescription));

  return {
    name: pattern,
    matchType: "contains",
    pattern,
    accountId: accounts.size === 1 ? latest.accountId : null,
    direction: latest.amount > 0 ? "in" : "out",
    expectedAmount,
    tolerancePct: maxDeviation === 0 ? 0 : Math.min(100, Math.ceil((maxDeviation / expectedAmount) * 100)),
    cadence,
    day: median(sorted.map((o) => Number(o.date.slice(8, 10)))),
    month: cadence === "yearly" ? Number(latest.date.slice(5, 7)) : null,
    startDate: sorted[0]!.date,
  };
}
