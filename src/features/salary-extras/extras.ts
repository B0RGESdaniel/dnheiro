import { addDays, type IsoDate } from "@/lib/dates";

/** How the 30 days of vacation are split into two periods. */
export type VacationSplit = "15/15" | "10/20";

export const SPLIT_DAYS: Record<VacationSplit, readonly [number, number]> = { "15/15": [15, 15], "10/20": [10, 20] };

/** A typed amount (cents) replaces the estimate; none keeps the estimate. */
type Override = { amount?: number };

export type VacationConfig = {
  split: VacationSplit;
  /** One per period of the split, in order: the first day and how many days. */
  periods: (Override & { start: IsoDate; days: number })[];
  /** Index of the period that also pays the 13th's first half, if any. */
  advance13thOnPeriod?: number;
  /** The advance's own typed amount. */
  advanceAmount?: number;
};

export type ThirteenthConfig = {
  /** What's left of the 13th (all of it without an advance), split evenly over these dates. */
  installments: (Override & { date: IsoDate })[];
};

export type YearConfig = { vacation: VacationConfig | null; thirteenth: ThirteenthConfig };

/** A year without its own configuration: the 13th in two halves, on 30/11 and 20/12; no vacation. */
export function defaultYearConfig(year: number): YearConfig {
  return { vacation: null, thirteenth: { installments: [{ date: `${year}-11-30` }, { date: `${year}-12-20` }] } };
}

/** Vacation pay comes this many days before the vacation starts (CLT). */
export const VACATION_PAY_DAYS_BEFORE = 2;

export type SalaryExtraEntry = {
  /** Stable within the year, to match an entry with its override in the editor. */
  key: string;
  date: IsoDate;
  name: string;
  amount: number;
  /** "estimated" from the salary; "scheduled" when the user typed the amount. */
  status: "estimated" | "scheduled";
};

/** The 1/3 bonus of a vacation period: salary × days / 30, a third of it. */
export function vacationThird(salary: number, days: number): number {
  return Math.round((salary * days) / 30 / 3);
}

/**
 * The income a year's 13th and vacations bring on top of the salary, from the monthly net salary.
 * Each vacation period adds only its 1/3 (the days themselves are salary paid early, which the
 * salary estimate already counts), paid 2 days before it starts. The 13th is one salary: half paid
 * with a vacation period when it carries the advance, the rest split over the installments.
 * Amounts are approximations of net pay; a typed amount replaces the estimate.
 */
export function salaryExtraEntries(salary: number, config: YearConfig): SalaryExtraEntry[] {
  const entries: SalaryExtraEntry[] = [];
  const entry = (key: string, date: IsoDate, name: string, estimate: number, typed: number | undefined) => {
    const amount = typed ?? estimate;
    if (amount > 0) entries.push({ key, date, name, amount, status: typed === undefined ? "estimated" : "scheduled" });
  };

  const vacation = config.vacation;
  const advancePeriod = vacation?.advance13thOnPeriod;
  const advance = vacation && advancePeriod !== undefined && vacation.periods[advancePeriod] ? Math.round(salary / 2) : 0;
  vacation?.periods.forEach((period, i) => {
    const payday = addDays(period.start, -VACATION_PAY_DAYS_BEFORE);
    entry(`vacation:${i}`, payday, `1/3 de férias (${period.days} dias)`, vacationThird(salary, period.days), period.amount);
    if (i === advancePeriod && advance > 0) entry("advance", payday, "13º salário (adiantamento nas férias)", advance, vacation.advanceAmount);
  });

  const installments = config.thirteenth.installments;
  const rest = salary - advance;
  const offset = advance > 0 ? 2 : 1;
  installments.forEach((installment, i) => {
    // Even split, the last one taking the rounding.
    const share = Math.round(rest / installments.length);
    const estimate = i === installments.length - 1 ? rest - share * (installments.length - 1) : share;
    entry(`thirteenth:${i}`, installment.date, `13º salário (${i + offset}ª parcela)`, estimate, installment.amount);
  });

  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}
