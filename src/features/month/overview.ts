import type { IsoDate } from "@/lib/dates";

/** Next date (from today on) that falls on `day`, clamped to the month's length. */
export function nextOnDayOfMonth(today: IsoDate, day: number): IsoDate {
  const pick = (year: number, month: number) => {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const thisMonth = pick(year, month);
  if (thisMonth >= today) return thisMonth;
  return month === 12 ? pick(year + 1, 1) : pick(year, month + 1);
}

export type UnpaidBill = { id: string; dueDate: IsoDate; owed: number; overdue: boolean };
