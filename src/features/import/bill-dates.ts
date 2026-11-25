import { addMonths, isValidIsoDate, type IsoDate } from "@/lib/dates";

/** Day `day` of the month containing `date`, clamped to the month's length (31 → 30 or 28). */
function onDay(date: IsoDate, day: number): IsoDate {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

function firstOfMonth(date: IsoDate, monthOffset: number): IsoDate {
  return addMonths(`${date.slice(0, 7)}-01`, monthOffset);
}

/** First date strictly after `after` that falls on `day` (clamped). */
export function nextOnDay(after: IsoDate, day: number): IsoDate {
  const sameMonth = onDay(after, day);
  return sameMonth > after ? sameMonth : onDay(firstOfMonth(after, 1), day);
}

/** Last date strictly before `before` that falls on `day` (clamped). */
function previousOnDay(before: IsoDate, day: number): IsoDate {
  const sameMonth = onDay(before, day);
  return sameMonth < before ? sameMonth : onDay(firstOfMonth(before, -1), day);
}

/** "Fatura_2026-11-10.csv", "Nubank_2026-11-10.csv" → "2026-11-10". */
export function dateFromFilename(filename: string): IsoDate | null {
  const m = /(\d{4}-\d{2}-\d{2})/.exec(filename);
  return m?.[1] && isValidIsoDate(m[1]) ? m[1] : null;
}

export type BillDates = { closeDate: IsoDate; dueDate: IsoDate };

/**
 * Best guess for a bill's dates, to prefill the import preview (the user can edit them).
 * - Date in the filename → due date, snapped to the card's due day in that month.
 * - Otherwise → the first closing day after the latest transaction, due right after it.
 */
export function inferBillDates(input: {
  filename: string;
  transactionDates: IsoDate[];
  closingDay: number;
  dueDay: number;
}): BillDates | null {
  const { filename, transactionDates, closingDay, dueDay } = input;

  const fromName = dateFromFilename(filename);
  if (fromName) {
    const dueDate = onDay(fromName, dueDay);
    return { dueDate, closeDate: previousOnDay(dueDate, closingDay) };
  }

  const latest = [...transactionDates].sort().at(-1);
  if (!latest) return null;
  // A purchase on the closing day itself still belongs to that bill.
  const closeDate = onDay(latest, closingDay) >= latest ? onDay(latest, closingDay) : nextOnDay(latest, closingDay);
  return { closeDate, dueDate: nextOnDay(closeDate, dueDay) };
}
