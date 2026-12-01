import { formatYearMonth, type YearMonth } from "@/lib/dates";

export const shortMonth = (ym: YearMonth) => formatYearMonth(ym).split(" ")[0]!.slice(0, 3);

/** "out–nov/26", or one month. */
export function span(first: YearMonth | null, last: YearMonth | null): string | null {
  if (!first || !last) return null;
  const year = `/${last.slice(2, 4)}`;
  return first === last ? `${shortMonth(last)}${year}` : `${shortMonth(first)}${first.slice(0, 4) === last.slice(0, 4) ? "" : `/${first.slice(2, 4)}`}–${shortMonth(last)}${year}`;
}
