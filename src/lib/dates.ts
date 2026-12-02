/**
 * Calendar-date helpers. Dates are plain "YYYY-MM-DD" strings representing a day
 * in America/Sao_Paulo; arithmetic runs in UTC so the host timezone never leaks in.
 */

export const TIME_ZONE = "America/Sao_Paulo";

export type IsoDate = string; // YYYY-MM-DD
export type YearMonth = string; // YYYY-MM

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH = /^(\d{4})-(\d{2})$/;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

function fromUtc(d: Date): IsoDate {
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [, y, mo, d] = m.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return fromUtc(date) === value;
}

/** "13/12/2025" → "2025-12-13". */
export function parseDmy(value: string): IsoDate {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : "";
  if (!isValidIsoDate(iso)) throw new Error(`Invalid date: "${value}"`);
  return iso;
}

export function parseIsoDate(value: string): IsoDate {
  const iso = value.trim();
  if (!isValidIsoDate(iso)) throw new Error(`Invalid date: "${value}"`);
  return iso;
}

/** Adds months, clamping to the last day of the target month (31/01 + 1 → 28/02). */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const m = ISO_DATE.exec(date);
  if (!m) throw new Error(`Invalid date: "${date}"`);
  const [, y, mo, d] = m.map(Number) as [number, number, number, number];
  const lastDay = new Date(Date.UTC(y, mo - 1 + months + 1, 0)).getUTCDate();
  return fromUtc(new Date(Date.UTC(y, mo - 1 + months, Math.min(d, lastDay))));
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const m = ISO_DATE.exec(date);
  if (!m) throw new Error(`Invalid date: "${date}"`);
  const [, y, mo, d] = m.map(Number) as [number, number, number, number];
  return fromUtc(new Date(Date.UTC(y, mo - 1, d + days)));
}

export function todayInSaoPaulo(now: Date = new Date()): IsoDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function currentYearMonth(now: Date = new Date()): YearMonth {
  return todayInSaoPaulo(now).slice(0, 7);
}

export function isValidYearMonth(value: string): boolean {
  const m = YEAR_MONTH.exec(value);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12;
}

export function shiftYearMonth(ym: YearMonth, months: number): YearMonth {
  return addMonths(`${ym}-01`, months).slice(0, 7);
}

/** How many months `to` is after `from` (negative when before). */
export function monthsBetween(from: YearMonth, to: YearMonth): number {
  return (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
}

/** Half-open range [start, end) covering the month. */
export function monthRange(ym: YearMonth): { start: IsoDate; end: IsoDate } {
  if (!isValidYearMonth(ym)) throw new Error(`Invalid month: "${ym}"`);
  const start = `${ym}-01`;
  return { start, end: addMonths(start, 1) };
}

const monthLabel = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-11" → "novembro de 2026". */
export function formatYearMonth(ym: YearMonth): string {
  return monthLabel.format(new Date(`${ym}-01T00:00:00Z`));
}

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

/** An instant as "25/11, 08:12" in São Paulo time. */
export function formatDateTime(date: Date): string {
  return dateTime.format(date);
}

/** "2026-11-24" → "24/11", where the year is clear from context. */
export function formatShortDate(date: IsoDate): string {
  const [, m, d] = date.split("-");
  return `${d}/${m}`;
}

/** "2026-11-24" → "24/11/2026". */
export function formatIsoDate(date: IsoDate): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias": how long ago an instant was. */
export function formatAgo(date: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}
