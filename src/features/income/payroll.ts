import { addDays, monthRange, shiftYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";

/**
 * Brazilian payroll (CLT) as the user's pay slips compute it: monthly salary with INSS, vacation
 * paid ahead with its third, and the 13th salary in two installments. Cents everywhere. Income
 * tax is left out: the salary is in the 2026 exemption range.
 */

/** One INSS bracket: up to `limit` the contribution is base × rate − deduction. */
type Bracket = { limit: number; rate: number; deduction: number };

/** INSS table by year (cents; rate in %). Deductions rounded as the pay slips do. */
const INSS_TABLES: Record<number, Bracket[]> = {
  2026: [
    { limit: 162100, rate: 7.5, deduction: 0 },
    { limit: 290284, rate: 9, deduction: 2432 },
    { limit: 435427, rate: 12, deduction: 11141 },
    { limit: 847555, rate: 14, deduction: 19850 },
  ],
};

function inssTable(year: number): Bracket[] {
  const known = Object.keys(INSS_TABLES).map(Number);
  // Years ahead use the latest table known; earlier ones the oldest.
  const pick = known.filter((y) => y <= year).at(-1) ?? Math.min(...known);
  return INSS_TABLES[pick]!;
}

/** The INSS withheld on a month's base, capped at the ceiling. */
export function inss(base: number, year: number): number {
  if (base <= 0) return 0;
  const table = inssTable(year);
  const capped = Math.min(base, table.at(-1)!.limit);
  const bracket = table.find((b) => capped <= b.limit)!;
  return Math.round((capped * bracket.rate) / 100 - bracket.deduction);
}

/** Net monthly salary of a full month. */
export function netSalary(gross: number, year: number): number {
  return gross - inss(gross, year);
}

export type Vacation = {
  id: string;
  /** First day off. */
  start: IsoDate;
  days: number;
  /** The 13th's first installment paid with the vacation (cents), or null. */
  thirteenthAdvance: number | null;
};

/** Vacation days that fall in each calendar month, in order. */
export function vacationDaysByMonth(start: IsoDate, days: number): { month: YearMonth; days: number }[] {
  const out: { month: YearMonth; days: number }[] = [];
  for (let i = 0; i < days; i++) {
    const month = addDays(start, i).slice(0, 7);
    const last = out.at(-1);
    if (last?.month === month) last.days++;
    else out.push({ month, days: 1 });
  }
  return out;
}

/** When the vacation is paid: two days before it starts, and no later than the end of the month before. */
export function vacationPayDate(start: IsoDate): IsoDate {
  const lastOfPrevious = addDays(`${start.slice(0, 7)}-01`, -1);
  const twoBefore = addDays(start, -2);
  return twoBefore < lastOfPrevious ? twoBefore : lastOfPrevious;
}

/** Vacation pay for `days` days: the days, their third, the INSS on both, and the net. */
function vacationAmounts(gross: number, days: number, year: number) {
  const pay = Math.round((gross * days) / 30);
  const third = Math.round(pay / 3);
  const tax = inss(pay + third, year);
  return { pay, third, inss: tax, net: pay + third - tax };
}

export type VacationPayment = {
  date: IsoDate;
  /** Days + third − INSS. */
  net: number;
  /** The 13th's advance paid with it (0 when none). */
  thirteenthAdvance: number;
  /** What lands in the account. */
  total: number;
};

export function vacationPayment(gross: number, vacation: Vacation): VacationPayment {
  const date = vacationPayDate(vacation.start);
  const { net } = vacationAmounts(gross, vacation.days, Number(date.slice(0, 4)));
  const advance = vacation.thirteenthAdvance ?? 0;
  return { date, net, thirteenthAdvance: advance, total: net + advance };
}

/**
 * The net salary of a month of work (the "competence"; it lands early the next month). Vacation
 * days in it are paid again as earnings and taken back as the advance already paid, in
 * proportion; the month's INSS runs on everything and discounts what the vacation withheld.
 */
export function monthlyNet(gross: number, competence: YearMonth, vacations: readonly Vacation[]): number {
  const year = Number(competence.slice(0, 4));
  let offDays = 0;
  let vacationEarnings = 0;
  let vacationInss = 0;
  let advanceBack = 0;
  for (const v of vacations) {
    const inMonth = vacationDaysByMonth(v.start, v.days).find((m) => m.month === competence)?.days ?? 0;
    if (inMonth === 0) continue;
    const whole = vacationAmounts(gross, v.days, Number(vacationPayDate(v.start).slice(0, 4)));
    const pay = Math.round((gross * inMonth) / 30);
    offDays += inMonth;
    vacationEarnings += pay + Math.round(pay / 3);
    vacationInss += Math.round((whole.inss * inMonth) / v.days);
    advanceBack += Math.round((whole.net * inMonth) / v.days);
  }
  if (offDays === 0) return netSalary(gross, year);
  const worked = Math.round((gross * Math.max(0, 30 - offDays)) / 30);
  const salaryInss = inss(worked + vacationEarnings, year) - vacationInss;
  return worked + vacationEarnings - vacationInss - salaryInss - advanceBack;
}

export type VacationSummary = {
  payment: VacationPayment;
  /** How much less each salary brings, by the month it lands in. */
  discounts: { month: YearMonth; amount: number }[];
  /** The money that is really extra: the vacation's net pay − the discounts (about the third). */
  extra: number;
};

export function vacationSummary(gross: number, vacation: Vacation): VacationSummary {
  const payment = vacationPayment(gross, vacation);
  const discounts = vacationDaysByMonth(vacation.start, vacation.days).map(({ month }) => ({
    month: shiftYearMonth(month, 1),
    amount: netSalary(gross, Number(month.slice(0, 4))) - monthlyNet(gross, month, [vacation]),
  }));
  return { payment, discounts, extra: payment.net - discounts.reduce((sum, d) => sum + d.amount, 0) };
}

/** The 13th's second installment: the full 13th − the advance − INSS on the full 13th. */
export function thirteenthSecond(gross: number, advance: number, year: number): number {
  return gross - advance - inss(gross, year);
}

export type PaycheckKind = "salary" | "vacation" | "thirteenth-first" | "thirteenth-second";

/** An expected deposit of the payroll. */
export type Paycheck = {
  kind: PaycheckKind;
  /** Expected day (approximate: matching is by month). */
  date: IsoDate;
  amount: number;
  /** The vacation it belongs to, when it's its payment or a salary with vacation days. */
  vacationId: string | null;
};

const FIRST_INSTALLMENT_DAY = "11-30";
const SECOND_INSTALLMENT_DAY = "12-20";

/**
 * The paychecks expected in a calendar month: the salary of the month before (with its vacation
 * days), the payment of vacations paid in it, and the 13th's installments (the first in
 * November, unless a vacation of the year advanced it; the second in December).
 */
export function paychecksInMonth(gross: number, month: YearMonth, vacations: readonly Vacation[]): Paycheck[] {
  const year = Number(month.slice(0, 4));
  const competence = shiftYearMonth(month, -1);
  const withDays = vacations.find((v) => vacationDaysByMonth(v.start, v.days).some((m) => m.month === competence));
  const out: Paycheck[] = [
    { kind: "salary", date: monthRange(month).start, amount: monthlyNet(gross, competence, vacations), vacationId: withDays?.id ?? null },
  ];
  for (const v of vacations) {
    const payment = vacationPayment(gross, v);
    if (payment.date.slice(0, 7) === month) out.push({ kind: "vacation", date: payment.date, amount: payment.total, vacationId: v.id });
  }
  const advance = vacations
    .filter((v) => v.thirteenthAdvance !== null && vacationPayDate(v.start).slice(0, 4) === String(year))
    .reduce((sum, v) => sum + (v.thirteenthAdvance ?? 0), 0);
  const firstInstallment = Math.round(gross / 2);
  if (month.endsWith("-11") && advance === 0) {
    out.push({ kind: "thirteenth-first", date: `${year}-${FIRST_INSTALLMENT_DAY}`, amount: firstInstallment, vacationId: null });
  }
  if (month.endsWith("-12")) {
    out.push({
      kind: "thirteenth-second",
      date: `${year}-${SECOND_INSTALLMENT_DAY}`,
      amount: thirteenthSecond(gross, advance > 0 ? advance : firstInstallment, year),
      vacationId: null,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
