import { describe, expect, it } from "vitest";
import {
  inss,
  monthlyNet,
  netSalary,
  paychecksInMonth,
  thirteenthSecond,
  vacationDaysByMonth,
  vacationPayDate,
  vacationPayment,
  vacationSummary,
  type Vacation,
} from "./payroll";

// The user's pay slips (2026): gross salary R$ 4.269,62.
const GROSS = 426962;
const may: Vacation = { id: "may", start: "2026-05-11", days: 10, thirteenthAdvance: 203303 };
const october: Vacation = { id: "oct", start: "2026-10-13", days: 20, thirteenthAdvance: null };

describe("inss", () => {
  it.each([
    [426962, 40094], // September slip: salary
    [379521, 34402], // vacation slip: 20 days + third
    [593458, 63234], // October slip: the month with overtime (305,52 + 326,82 of vacation)
    [150000, 11250],
    [2000000, 98808], // capped at the ceiling
  ])("on %d → %d", (base, expected) => {
    expect(inss(base, 2026)).toBe(expected);
  });

  it("uses the latest table for years ahead", () => {
    expect(inss(GROSS, 2028)).toBe(40094);
  });
});

describe("netSalary", () => {
  it("matches the September slip", () => {
    expect(netSalary(GROSS, 2026)).toBe(386868);
  });
});

describe("vacations", () => {
  it("splits the days by month", () => {
    expect(vacationDaysByMonth("2026-10-13", 20)).toEqual([
      { month: "2026-10", days: 19 },
      { month: "2026-11", days: 1 },
    ]);
  });

  it.each([
    ["2026-05-11", "2026-04-30"],
    ["2026-10-13", "2026-09-30"],
    ["2027-06-01", "2027-05-30"],
    ["2027-06-02", "2027-05-31"],
  ])("starting %s is paid %s", (start, paid) => {
    expect(vacationPayDate(start)).toBe(paid);
  });

  it("pays the October vacation as the slip did", () => {
    expect(vacationPayment(GROSS, october)).toEqual({ date: "2026-09-30", net: 345119, thirteenthAdvance: 0, total: 345119 });
  });

  it("adds the 13th's advance to the payment", () => {
    expect(vacationPayment(GROSS, { ...october, thirteenthAdvance: 213481 }).total).toBe(345119 + 213481);
  });
});

describe("monthlyNet", () => {
  it("is the full net salary in a month without vacation", () => {
    expect(monthlyNet(GROSS, "2026-09", [october])).toBe(386868);
  });

  it("matches the October slip without its overtime", () => {
    // Slip: 2.023,61 with R$ 763,60 of overtime + DSR, whose INSS is 14%.
    expect(monthlyNet(GROSS, "2026-10", [october])).toBe(136691);
  });

  it("takes back the advance of the vacation's last day in November", () => {
    expect(monthlyNet(GROSS, "2026-11", [october])).toBe(373786);
  });

  it("handles 15 days inside one month", () => {
    const vacation: Vacation = { id: "v", start: "2027-05-03", days: 15, thirteenthAdvance: null };
    expect(vacationPayment(GROSS, vacation).net).toBe(261455);
    expect(monthlyNet(GROSS, "2027-05", [vacation])).toBe(186780);
  });
});

describe("vacationSummary", () => {
  it("shows each reduced salary and what is really extra", () => {
    expect(vacationSummary(GROSS, october)).toEqual({
      payment: { date: "2026-09-30", net: 345119, thirteenthAdvance: 0, total: 345119 },
      discounts: [
        { month: "2026-11", amount: 386868 - 136691 },
        { month: "2026-12", amount: 386868 - 373786 },
      ],
      extra: 345119 - (386868 - 136691) - (386868 - 373786),
    });
  });
});

describe("thirteenthSecond", () => {
  it("discounts the advance and the INSS on the whole 13th", () => {
    expect(thirteenthSecond(GROSS, 203303, 2026)).toBe(183565);
  });
});

describe("paychecksInMonth", () => {
  const vacations = [may, october];
  const brief = (month: string, list: readonly Vacation[] = vacations) =>
    paychecksInMonth(GROSS, month, list).map((p) => [p.kind, p.date, p.amount]);

  it("expects the vacation payment beside the salary", () => {
    expect(brief("2026-09")).toEqual([
      ["salary", "2026-09-01", 386868],
      ["vacation", "2026-09-30", 345119],
    ]);
  });

  it("expects the reduced salary after the vacation, and no first installment when it was advanced", () => {
    expect(brief("2026-11")).toEqual([["salary", "2026-11-01", 136691]]);
  });

  it("expects the second installment in December", () => {
    expect(brief("2026-12")).toEqual([
      ["salary", "2026-12-01", 373786],
      ["thirteenth-second", "2026-12-20", 183565],
    ]);
  });

  it("expects the first installment in November when no vacation advanced it", () => {
    expect(brief("2027-11", [])).toEqual([
      ["salary", "2027-11-01", 386868],
      ["thirteenth-first", "2027-11-30", 213481],
    ]);
    expect(brief("2027-12", [])).toEqual([
      ["salary", "2027-12-01", 386868],
      ["thirteenth-second", "2027-12-20", 426962 - 213481 - 40094],
    ]);
  });

  it("marks the salary that carries vacation days", () => {
    expect(paychecksInMonth(GROSS, "2026-11", vacations)[0]!.vacationId).toBe("oct");
  });
});
